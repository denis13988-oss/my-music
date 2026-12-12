package app.mymusic;

import android.Manifest;
import android.content.ContentUris;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.StatFs;
import android.provider.MediaStore;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Синхронизация дома по Wi-Fi:
 *  1) досылает на ПК прослушивания и ♥, сделанные без связи;
 *  2) скачивает на телефон выбранное (всё / избранное / исполнители / альбомы), с докачкой
 *     после обрыва и проверкой свободного места;
 *  3) по желанию удаляет с телефона то, что синхронизация когда-то скачала, а теперь не выбрано
 *     (скачанное руками не трогает);
 *  4) по желанию заливает на ПК музыку, которая лежит на телефоне (в папку «С телефона»).
 * Настройки — prefs "sync" (JSON), состояние — state() для интерфейса.
 */
final class Sync {
    private Sync() { }

    private static final AtomicBoolean running = new AtomicBoolean(false);
    private static volatile boolean cancel = false;
    private static volatile String phase = "", err = "", note = "";
    private static final AtomicInteger done = new AtomicInteger(), total = new AtomicInteger(), failed = new AtomicInteger();
    private static final AtomicLong bytesDone = new AtomicLong(), bytesTotal = new AtomicLong();
    private static volatile int upDone = 0, upTotal = 0;
    static final long RESERVE = 300L << 20;  // оставляем свободными 300 МБ

    static SharedPreferences prefs(Context c) { return Bridge.prefs(c); }

    static JSONObject cfg(Context c) {
        try { return new JSONObject(prefs(c).getString("sync", "{}")); } catch (Exception e) { return new JSONObject(); }
    }

    static void setCfg(Context c, String json) {
        try {
            JSONObject o = new JSONObject(json);
            prefs(c).edit().putString("sync", o.toString()).apply();
            SyncJob.schedule(c, o.optBoolean("auto", true));
        } catch (Exception ignored) { }
    }

    static boolean selected(JSONObject s) {
        return s.optBoolean("all") || s.optBoolean("favs") || s.optBoolean("pls") || len(s.optJSONArray("artists")) > 0 || len(s.optJSONArray("albums")) > 0;
    }

    private static int len(JSONArray a) { return a == null ? 0 : a.length(); }

    static long free(Context c) {
        try { return new StatFs(Downloads.dir(c).getPath()).getAvailableBytes(); } catch (Throwable e) { return -1; }
    }

    static JSONObject state(Context c) {
        JSONObject o = new JSONObject();
        try {
            o.put("running", running.get()).put("phase", phase).put("err", err).put("note", note)
                    .put("done", done.get()).put("total", total.get()).put("failed", failed.get())
                    .put("bytes", bytesDone.get()).put("bytes_total", bytesTotal.get())
                    .put("up_done", upDone).put("up_total", upTotal)
                    .put("last", prefs(c).getLong("sync_last", 0)).put("last_msg", prefs(c).getString("sync_last_msg", ""))
                    .put("res", new JSONObject(prefs(c).getString("sync_last_res", "{}")))
                    .put("free", free(c)).put("cfg", cfg(c)).put("audio_perm", hasAudioPerm(c));
        } catch (Exception ignored) { }
        return o;
    }

    static void cancel() { cancel = true; }

    static void startAsync(Context c, boolean manual) {
        final Context app = c.getApplicationContext();
        new Thread(() -> run(app, manual), "mm-sync").start();
    }

    /** Один проход синхронизации. manual — нажали кнопку (иначе: автоматически, молча). */
    static void run(Context c, boolean manual) {
        if (!running.compareAndSet(false, true)) return;
        cancel = false;
        err = ""; note = ""; phase = "connect";
        done.set(0); total.set(0); failed.set(0); bytesDone.set(0); bytesTotal.set(0); upDone = 0; upTotal = 0;
        try {
            if (!Conn.paired(c)) { err = "Сначала подключи телефон к ПК."; return; }
            if (!Conn.LAN.equals(Conn.kind())) Conn.probe(c);
            if (Conn.NONE.equals(Conn.kind())) {
                err = "Нет связи с ПК: он выключен, программа не запущена или нет интернета.";
                return;
            }
            // сама по себе синхронизация идёт только по Wi-Fi (не тратим мобильный трафик), кнопкой — где угодно
            if (!manual && Conn.metered(c)) return;
            final String base = Conn.server(c);
            JSONObject s = cfg(c);

            phase = "stats";
            flushPlays(c, base);
            flushFavs(c, base);

            int got = 0, removed = 0, sent = 0;
            if (selected(s) || s.optBoolean("del")) {
                phase = "plan";
                JSONObject plan = new JSONObject(http(base + "/api/sync/plan", "POST", planBody(s)));
                JSONArray list = plan.getJSONArray("tracks");
                Set<String> want = new HashSet<>();
                List<JSONObject> need = new ArrayList<>();
                long needBytes = 0;
                for (int i = 0; i < list.length(); i++) {
                    JSONObject t = list.getJSONObject(i);
                    want.add(t.getString("id"));
                    if (Downloads.find(c, t.getString("id")) == null) {
                        need.add(t);
                        File part = new File(Downloads.dir(c), t.getString("id") + t.getString("ext") + ".part");
                        needBytes += Math.max(0, t.optLong("size") - (part.exists() ? part.length() : 0));
                    }
                }
                // удаление: только то, что скачала синхронизация, и только если включено
                Set<String> synced = set(c, "synced");
                if (s.optBoolean("del")) {
                    phase = "delete";
                    for (Iterator<String> it = synced.iterator(); it.hasNext(); ) {
                        String id = it.next();
                        if (!want.contains(id)) {
                            Downloads.delete(c, id);
                            it.remove();
                            removed++;
                        }
                    }
                    putSet(c, "synced", synced);
                }
                long fr = free(c);
                if (fr >= 0 && needBytes > fr - RESERVE) {
                    err = "Не хватает места на телефоне: нужно " + mb(needBytes) + ", свободно " + mb(Math.max(0, fr - RESERVE))
                            + ". Выбери меньше или освободи место.";
                    return;
                }
                phase = "download";
                total.set(need.size());
                bytesTotal.set(needBytes);
                got = download(c, base, need, synced);
            }
            if (s.optBoolean("up") && hasAudioPerm(c) && !cancel) {
                phase = "upload";
                sent = upload(c, base);
            }
            phase = "finish";
            try { http(base + "/api/sync/done", "POST", "{}"); } catch (Exception ignored) { }
            // итог числами: текст собирает интерфейс (и переводит)
            JSONObject res = new JSONObject().put("got", got).put("removed", removed).put("sent", sent)
                    .put("failed", failed.get()).put("stopped", cancel);
            note = res.toString();
            prefs(c).edit().putLong("sync_last", System.currentTimeMillis()).putString("sync_last_res", note)
                    .putString("sync_last_msg", "").apply();
        } catch (Exception e) {
            err = "Синхронизация прервалась: нет связи с ПК. Продолжу с того же места в следующий раз.";
        } finally {
            if (!err.isEmpty() && manual) prefs(c).edit().putString("sync_last_msg", err).apply();
            phase = "";
            running.set(false);
        }
    }

    private static String planBody(JSONObject s) throws Exception {
        return new JSONObject().put("all", s.optBoolean("all")).put("favs", s.optBoolean("favs")).put("pls", s.optBoolean("pls"))
                .put("artists", s.optJSONArray("artists") == null ? new JSONArray() : s.optJSONArray("artists"))
                .put("albums", s.optJSONArray("albums") == null ? new JSONArray() : s.optJSONArray("albums")).toString();
    }

    /* ---------- скачивание с докачкой ---------- */

    private static int download(Context c, String base, List<JSONObject> need, Set<String> synced) throws Exception {
        AtomicInteger ok = new AtomicInteger();
        ExecutorService ex = Executors.newFixedThreadPool(2);
        for (JSONObject t : need) {
            ex.execute(() -> {
                if (cancel) return;
                String id = t.optString("id");
                if (Downloads.active.putIfAbsent(id, 0) != null) return;   // уже качается вручную
                try {
                    if (fetch(c, base, id, t.optString("ext"), t.optLong("size"))) {
                        ok.incrementAndGet();
                        synchronized (synced) { synced.add(id); putSet(c, "synced", synced); }
                    } else failed.incrementAndGet();
                } finally {
                    Downloads.active.remove(id);
                    done.incrementAndGet();
                }
            });
        }
        ex.shutdown();
        while (!ex.awaitTermination(1, TimeUnit.SECONDS)) {
            if (cancel) ex.shutdownNow();
        }
        return ok.get();
    }

    /** Один трек: докачивает .part с места обрыва. */
    static boolean fetch(Context c, String base, String id, String ext, long size) {
        if (!id.matches("[0-9a-f]{6,40}") || !ext.matches("\\.[a-z0-9]{2,5}")) return false;
        File out = new File(Downloads.dir(c), id + ext), part = new File(Downloads.dir(c), id + ext + ".part");
        for (int attempt = 0; attempt < 3 && !cancel; attempt++) {
            HttpURLConnection con = null;
            try {
                long have = part.exists() ? part.length() : 0;
                if (size > 0 && have > size) { part.delete(); have = 0; }
                con = (HttpURLConnection) new URL(base + "/stream/" + id).openConnection();
                con.setConnectTimeout(8000);
                con.setReadTimeout(30000);
                if (have > 0) con.setRequestProperty("Range", "bytes=" + have + "-");
                int rc = con.getResponseCode();
                if (rc == 404) return false;
                boolean append = rc == 206 && have > 0;
                if (!append) have = 0;
                if (rc != 200 && rc != 206) throw new Exception("http " + rc);
                long expect = size > 0 ? size : (con.getContentLengthLong() > 0 ? have + con.getContentLengthLong() : -1);
                try (InputStream in = con.getInputStream(); FileOutputStream fo = new FileOutputStream(part, append)) {
                    byte[] buf = new byte[64 * 1024];
                    int n;
                    long got = have;
                    while ((n = in.read(buf)) > 0) {
                        if (cancel) return false;
                        fo.write(buf, 0, n);
                        got += n;
                        bytesDone.addAndGet(n);
                        if (expect > 0) Downloads.active.put(id, (int) Math.min(99, got * 100 / expect));
                    }
                }
                if (expect > 0 && part.length() != expect) throw new Exception("обрыв");
                return part.renameTo(out);
            } catch (Exception e) {
                try { Thread.sleep(1500L * (attempt + 1)); } catch (InterruptedException ie) { return false; }
            } finally {
                if (con != null) con.disconnect();
            }
        }
        return false;   // .part остаётся — докачаем в следующий раз
    }

    /* ---------- музыка с телефона → на ПК ---------- */

    static boolean hasAudioPerm(Context c) {
        try {
            String p = Build.VERSION.SDK_INT >= 33 ? Manifest.permission.READ_MEDIA_AUDIO : Manifest.permission.READ_EXTERNAL_STORAGE;
            return c.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED;
        } catch (Throwable e) { return false; }
    }

    private static int upload(Context c, String base) throws Exception {
        Set<String> sentBefore = set(c, "uploaded");
        List<long[]> ids = new ArrayList<>();          // {_id, size}
        JSONArray items = new JSONArray();
        String[] cols = {MediaStore.Audio.Media._ID, MediaStore.Audio.Media.DISPLAY_NAME, MediaStore.Audio.Media.SIZE,
                MediaStore.Audio.Media.ARTIST, MediaStore.Audio.Media.TITLE};
        try (Cursor cu = c.getContentResolver().query(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, cols,
                MediaStore.Audio.Media.IS_MUSIC + " != 0", null, null)) {
            while (cu != null && cu.moveToNext()) {
                String name = cu.getString(1);
                long size = cu.getLong(2);
                if (name == null || size <= 0 || sentBefore.contains(name + "|" + size)) continue;
                String artist = cu.getString(3);
                if (artist == null || "<unknown>".equals(artist)) artist = "";
                ids.add(new long[]{cu.getLong(0), size});
                items.put(new JSONObject().put("name", name).put("size", size).put("artist", artist).put("title", cu.getString(4) == null ? "" : cu.getString(4)));
            }
        }
        if (items.length() == 0) return 0;
        JSONArray miss = new JSONObject(http(base + "/api/sync/have", "POST", items.toString())).getJSONArray("missing");
        // то, что на ПК уже есть, запоминаем, чтобы не спрашивать каждый раз
        Set<Integer> missSet = new HashSet<>();
        for (int i = 0; i < miss.length(); i++) missSet.add(miss.getInt(i));
        for (int i = 0; i < items.length(); i++) {
            if (!missSet.contains(i)) sentBefore.add(items.getJSONObject(i).getString("name") + "|" + items.getJSONObject(i).getLong("size"));
        }
        putSet(c, "uploaded", sentBefore);
        upTotal = miss.length();
        int sent = 0;
        for (int k = 0; k < miss.length() && !cancel; k++) {
            int i = miss.getInt(k);
            JSONObject it = items.getJSONObject(i);
            Uri u = ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, ids.get(i)[0]);
            if (put(c, base, u, it.getString("name"), it.getLong("size"))) {
                sent++;
                sentBefore.add(it.getString("name") + "|" + it.getLong("size"));
                putSet(c, "uploaded", sentBefore);
            }
            upDone = k + 1;
        }
        return sent;
    }

    private static boolean put(Context c, String base, Uri u, String name, long size) {
        HttpURLConnection con = null;
        try (InputStream in = c.getContentResolver().openInputStream(u)) {
            if (in == null) return false;
            con = (HttpURLConnection) new URL(base + "/api/sync/upload?name=" + URLEncoder.encode(name, "UTF-8") + "&size=" + size).openConnection();
            con.setRequestMethod("PUT");
            con.setDoOutput(true);
            con.setFixedLengthStreamingMode(size);
            con.setConnectTimeout(8000);
            con.setReadTimeout(60000);
            try (OutputStream o = con.getOutputStream()) {
                byte[] buf = new byte[64 * 1024];
                int n;
                while ((n = in.read(buf)) > 0) { if (cancel) return false; o.write(buf, 0, n); }
            }
            return con.getResponseCode() == 200;
        } catch (Exception e) {
            return false;
        } finally { if (con != null) con.disconnect(); }
    }

    /* ---------- прослушивания и ♥, сделанные без связи ---------- */

    private static void flushPlays(Context c, String base) {
        synchronized (PlayerService.class) {
            SharedPreferences p = prefs(c);
            String all = p.getString("pending", "");
            if (all.isEmpty()) return;
            StringBuilder left = new StringBuilder();
            boolean down = false;
            for (String x : all.split(",")) {
                if (x.isEmpty()) continue;
                int code = 0;
                if (!down) { try { code = status(base + "/api/play/" + x, "POST", ""); } catch (Exception e) { code = 0; } }
                if (code != 200 && code != 404) {
                    down = true;
                    if (left.length() > 0) left.append(',');
                    left.append(x);
                }
            }
            p.edit().putString("pending", left.toString()).apply();
        }
    }

    /** ♥, поставленные без связи: id → включено. */
    static synchronized void favLater(Context c, String id, boolean on) {
        if (id == null || !id.matches("[0-9a-f]{6,40}")) return;
        try {
            JSONObject q = new JSONObject(prefs(c).getString("favq", "{}"));
            q.put(id, on);
            prefs(c).edit().putString("favq", q.toString()).apply();
        } catch (Exception ignored) { }
    }

    static synchronized void flushFavs(Context c, String base) {
        try {
            JSONObject q = new JSONObject(prefs(c).getString("favq", "{}"));
            JSONObject left = new JSONObject();
            for (Iterator<String> it = q.keys(); it.hasNext(); ) {
                String id = it.next();
                int code;
                try { code = status(base + "/api/fav/" + id, "POST", "{\"on\":" + q.getBoolean(id) + "}"); } catch (Exception e) { code = 0; }
                if (code != 200 && code != 404) left.put(id, q.getBoolean(id));
            }
            prefs(c).edit().putString("favq", left.toString()).apply();
        } catch (Exception ignored) { }
    }

    /* ---------- мелочи ---------- */

    private static HttpURLConnection open(String url, String method, String body) throws Exception {
        HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
        con.setConnectTimeout(6000);
        con.setReadTimeout(60000);
        con.setRequestMethod(method);
        con.setRequestProperty("Accept-Encoding", "identity");
        if (body != null && !"GET".equals(method)) {
            byte[] b = body.getBytes(StandardCharsets.UTF_8);
            con.setDoOutput(true);
            con.setRequestProperty("Content-Type", "application/json");
            con.setFixedLengthStreamingMode(b.length);
            try (OutputStream o = con.getOutputStream()) { o.write(b); }
        }
        return con;
    }

    static String http(String url, String method, String body) throws Exception {
        HttpURLConnection con = open(url, method, body);
        try {
            if (con.getResponseCode() != 200) throw new Exception("http " + con.getResponseCode());
            try (InputStream in = con.getInputStream()) { return new String(Conn.readAll(in, 64 << 20), StandardCharsets.UTF_8); }
        } finally { con.disconnect(); }
    }

    private static int status(String url, String method, String body) throws Exception {
        HttpURLConnection con = open(url, method, body);
        try { return con.getResponseCode(); } finally { con.disconnect(); }
    }

    static Set<String> set(Context c, String k) {
        Set<String> s = new HashSet<>();
        try {
            JSONArray a = new JSONArray(prefs(c).getString(k, "[]"));
            for (int i = 0; i < a.length(); i++) s.add(a.getString(i));
        } catch (Exception ignored) { }
        return s;
    }

    static void putSet(Context c, String k, Set<String> s) {
        JSONArray a = new JSONArray();
        for (String x : s) a.put(x);
        prefs(c).edit().putString(k, a.toString()).apply();
    }

    static String mb(long b) { return b > 1e9 ? String.format("%.1f ГБ", b / 1e9) : Math.round(b / 1e6) + " МБ"; }
}
