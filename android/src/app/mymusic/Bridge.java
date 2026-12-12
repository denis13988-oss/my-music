package app.mymusic;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.webkit.JavascriptInterface;

import org.json.JSONArray;

import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** Методы, которые интерфейс (JavaScript) вызывает как Android.xxx(). */
public class Bridge {
    private final Context ctx;
    private volatile String found = "";

    Bridge(Context c) { ctx = c; }

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("cfg", Context.MODE_PRIVATE); }

    /** Адрес ПК с ключом (дома или через интернет), см. Conn. */
    static String server(Context c) { return Conn.server(c); }

    @JavascriptInterface
    public String getServer() { try { return server(ctx); } catch (Throwable t) { Crash.note(t); return ""; } }

    @JavascriptInterface
    public void setServer(String url) { try { prefs(ctx).edit().putString("server", url == null ? "" : url.trim()).apply(); } catch (Throwable t) { Crash.note(t); } }

    /* ---------- подключение дома и вне дома ---------- */
    private volatile String connRes = "", pairRes = "";
    static volatile String pendingLink = "";   // ссылка из QR, открытая камерой телефона

    /** Проверить адреса и выбрать лучший; ответ — connResult(). */
    @JavascriptInterface
    public void connStart() { try {
        connRes = "";
        new Thread(() -> connRes = Conn.probe(ctx).toString()).start();
    } catch (Throwable t) { Crash.note(t); } }

    /** "" пока проверяем, иначе JSON состояния. */
    @JavascriptInterface
    public String connResult() { try { return connRes; } catch (Throwable t) { Crash.note(t); return ""; } }

    @JavascriptInterface
    public String connInfo() { try { return Conn.status(ctx).toString(); } catch (Throwable t) { Crash.note(t); return "{}"; } }

    /** Привязка: код с экрана ПК и (необязательно) адрес ПК; ответ — pairResult(). */
    @JavascriptInterface
    public void pairStart(String code, String addr) { try {
        pairRes = "";
        new Thread(() -> {
            java.util.List<String> lan = new java.util.ArrayList<>(), rem = new java.util.ArrayList<>();
            String a = addr == null ? "" : addr.trim().replaceAll("/+$", "");
            if (!a.isEmpty()) {
                if (!a.matches("^https?://.*")) a = "http://" + a;
                if (!a.matches(".*:\\d+$")) a += ":8090";
                (a.startsWith("https://") ? rem : lan).add(a);
            }
            String r = Conn.pair(ctx, code, lan, rem, "");
            pairRes = "ok".equals(r) ? "ok" : "err:" + r;
        }).start();
    } catch (Throwable t) { Crash.note(t); } }

    /** Привязка по ссылке из QR (mymusic://pair?...). */
    @JavascriptInterface
    public void pairLink(String link) { try {
        pairRes = "";
        new Thread(() -> {
            String r = Conn.pairLink(ctx, link);
            pairRes = "ok".equals(r) ? "ok" : "err:" + r;
        }).start();
    } catch (Throwable t) { Crash.note(t); } }

    @JavascriptInterface
    public String pairResult() { try { return pairRes; } catch (Throwable t) { Crash.note(t); return ""; } }

    /* ---------- синхронизация (Sync.java) ---------- */
    @JavascriptInterface
    public String syncState() { try { return Sync.state(ctx).toString(); } catch (Throwable t) { Crash.note(t); return "{}"; } }

    @JavascriptInterface
    public void syncSet(String json) { try { Sync.setCfg(ctx, json); } catch (Throwable t) { Crash.note(t); } }

    @JavascriptInterface
    public void syncStart() { try { Sync.startAsync(ctx, true); } catch (Throwable t) { Crash.note(t); } }

    /** Автоматическая синхронизация (вернулся домой): молча, только по Wi-Fi. */
    @JavascriptInterface
    public void syncAuto() { try { if (Sync.cfg(ctx).optBoolean("auto", true)) Sync.startAsync(ctx, false); } catch (Throwable t) { Crash.note(t); } }

    @JavascriptInterface
    public void syncCancel() { try { Sync.cancel(); } catch (Throwable t) { Crash.note(t); } }

    /** ♥ без связи с ПК: отправится при следующей синхронизации. */
    @JavascriptInterface
    public void favLater(String id, boolean on) { try { Sync.favLater(ctx, id, on); } catch (Throwable t) { Crash.note(t); } }

    /** Разрешение читать музыку на телефоне (для загрузки её на ПК). */
    @JavascriptInterface
    public void askAudioPerm() { try {
        MainActivity a = MainActivity.inst;
        if (a != null) a.runOnUiThread(a::askAudioPerm);
    } catch (Throwable t) { Crash.note(t); } }

    @JavascriptInterface
    public String takeLink() { try { String l = pendingLink; pendingLink = ""; return l; } catch (Throwable t) { Crash.note(t); return ""; } }

    @JavascriptInterface
    public void unpair() { try { Conn.unpair(ctx); } catch (Throwable t) { Crash.note(t); } }

    /** Качество потока: auto | orig | 192 | 128 | 64. */
    @JavascriptInterface
    public void setQuality(String q) { try {
        if (q != null && q.matches("auto|orig|192|128|96|64")) prefs(ctx).edit().putString("q", q).apply();
    } catch (Throwable t) { Crash.note(t); } }

    /* ---------- поиск ПК в сети ---------- */
    @JavascriptInterface
    public void discoverStart() { try {
        found = "";
        new Thread(() -> {
            String res = "none";
            try (DatagramSocket sock = new DatagramSocket()) {
                sock.setBroadcast(true);
                sock.setSoTimeout(1200);
                byte[] q = "MUSICSRV?".getBytes(StandardCharsets.UTF_8);
                List<InetAddress> targets = new ArrayList<>();
                targets.add(InetAddress.getByName("255.255.255.255"));
                try {
                    for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                        if (!ni.isUp() || ni.isLoopback()) continue;
                        for (InterfaceAddress ia : ni.getInterfaceAddresses()) {
                            if (ia.getBroadcast() != null) targets.add(ia.getBroadcast());
                        }
                    }
                } catch (Exception ignored) { }
                for (int attempt = 0; attempt < 3 && "none".equals(res); attempt++) {
                    for (InetAddress t : targets) {
                        try { sock.send(new DatagramPacket(q, q.length, t, 8091)); } catch (Exception ignored) { }
                    }
                    try {
                        byte[] buf = new byte[64];
                        DatagramPacket p = new DatagramPacket(buf, buf.length);
                        sock.receive(p);
                        String s = new String(buf, 0, p.getLength(), StandardCharsets.UTF_8).trim();
                        if (s.startsWith("MUSICSRV:")) {
                            int port = Integer.parseInt(s.substring(9));
                            res = "http://" + p.getAddress().getHostAddress() + ":" + port;
                        }
                    } catch (Exception ignored) { }
                }
            } catch (Exception ignored) { }
            found = res;
        }).start();
    } catch (Throwable t) { Crash.note(t); } }

    /** "" пока идёт поиск, "none" если не найден, иначе адрес. */
    @JavascriptInterface
    public String discoverResult() { try { return found; } catch (Throwable t) { Crash.note(t); return ""; } }

    /* ---------- плеер ---------- */
    private void send(String action) {
        Intent i = new Intent(ctx, PlayerService.class).setAction(action);
        try { ctx.startForegroundService(i); } catch (Exception ignored) { }
    }

    @JavascriptInterface
    public void play(String queueJson, int index) { try {
        try {
            JSONArray q = new JSONArray(queueJson);
            if (q.length() == 0) return;
            PlayerService.pendingQueue = q;
            PlayerService.pendingIndex = Math.max(0, Math.min(index, q.length() - 1));
            send(PlayerService.A_PLAY);
        } catch (Exception ignored) { }
    } catch (Throwable t) { Crash.note(t); } }

    @JavascriptInterface
    public void toggle() { try { if (PlayerService.inst != null) send(PlayerService.A_TOGGLE); } catch (Throwable t) { Crash.note(t); } }

    @JavascriptInterface
    public void next() { try { if (PlayerService.inst != null) send(PlayerService.A_NEXT); } catch (Throwable t) { Crash.note(t); } }

    @JavascriptInterface
    public void prev() { try { if (PlayerService.inst != null) send(PlayerService.A_PREV); } catch (Throwable t) { Crash.note(t); } }

    @JavascriptInterface
    public void seek(int ms) { try {
        PlayerService s = PlayerService.inst;
        if (s != null) s.post(() -> s.seekTo(ms));
    } catch (Throwable t) { Crash.note(t); } }

    @JavascriptInterface
    public String state() { try {
        PlayerService s = PlayerService.inst;
        return s == null ? "{\"id\":null,\"pos\":0,\"dur\":0,\"playing\":false}" : s.stateJson();
    } catch (Throwable t) { Crash.note(t); return "{}"; } }

    /* ---------- эквалайзер ---------- */
    @JavascriptInterface
    public String eqInfo() { try { return Eq.info(ctx); } catch (Throwable t) { Crash.note(t); return "{}"; } }

    @JavascriptInterface
    public void eqSetBand(int band, int millibel) { try {
        prefs(ctx).edit().putInt("eq_l" + band, millibel).apply();
        applyEq();
    } catch (Throwable t) { Crash.note(t); } }

    @JavascriptInterface
    public void eqSetOn(boolean on) { try {
        prefs(ctx).edit().putBoolean("eq_on", on).apply();
        applyEq();
    } catch (Throwable t) { Crash.note(t); } }

    /* ---------- звук: переходы и выравнивание громкости ---------- */
    @JavascriptInterface
    public void sndSet(String json) { try {
        prefs(ctx).edit().putString("snd", json == null ? "{}" : json).apply();
        PlayerService s = PlayerService.inst;
        if (s != null) s.post(s::applySnd);
    } catch (Throwable t) { Crash.note(t); } }

    private void applyEq() {
        PlayerService s = PlayerService.inst;
        if (s != null) s.post(s::applyEq);
    }

    /* ---------- загрузки ---------- */
    @JavascriptInterface
    public void download(String id, String ext) { try { Downloads.start(ctx, server(ctx), id, ext); } catch (Throwable t) { Crash.note(t); } }

    @JavascriptInterface
    public String downloads() { try { return Downloads.json(ctx); } catch (Throwable t) { Crash.note(t); return "{}"; } }

    @JavascriptInterface
    public void deleteDownload(String id) { try { Downloads.delete(ctx, id); } catch (Throwable t) { Crash.note(t); } }

    /** Язык, выбранный в приложении ("" — как в системе): подписи уведомления плеера. */
    @JavascriptInterface
    public void setLang(String l) { try { prefs(ctx).edit().putString("lang", l == null ? "" : l).apply(); } catch (Throwable t) { Crash.note(t); } }

    /* ---------- тактильный отклик (мобильный интерфейс) ---------- */
    @JavascriptInterface
    public void haptic() {
        try { MainActivity a = MainActivity.inst; if (a != null) a.haptic(); } catch (Throwable ignored) { }
    }

    // Bandcamp: «Открыть» — страница в браузере телефона (только https)
    @JavascriptInterface
    public void openUrl(String url) { try {
        if (url == null || !url.startsWith("https://")) return;
        android.content.Intent i = new android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(url));
        i.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
        ctx.startActivity(i);
    } catch (Throwable t) { Crash.note(t); } }
}
