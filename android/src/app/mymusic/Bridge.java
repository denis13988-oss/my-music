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
    public String getServer() { return server(ctx); }

    @JavascriptInterface
    public void setServer(String url) { prefs(ctx).edit().putString("server", url == null ? "" : url.trim()).apply(); }

    /* ---------- подключение дома и вне дома ---------- */
    private volatile String connRes = "", pairRes = "";
    static volatile String pendingLink = "";   // ссылка из QR, открытая камерой телефона

    /** Проверить адреса и выбрать лучший; ответ — connResult(). */
    @JavascriptInterface
    public void connStart() {
        connRes = "";
        new Thread(() -> connRes = Conn.probe(ctx).toString()).start();
    }

    /** "" пока проверяем, иначе JSON состояния. */
    @JavascriptInterface
    public String connResult() { return connRes; }

    @JavascriptInterface
    public String connInfo() { return Conn.status(ctx).toString(); }

    /** Привязка: код с экрана ПК и (необязательно) адрес ПК; ответ — pairResult(). */
    @JavascriptInterface
    public void pairStart(String code, String addr) {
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
    }

    /** Привязка по ссылке из QR (mymusic://pair?...). */
    @JavascriptInterface
    public void pairLink(String link) {
        pairRes = "";
        new Thread(() -> {
            String r = Conn.pairLink(ctx, link);
            pairRes = "ok".equals(r) ? "ok" : "err:" + r;
        }).start();
    }

    @JavascriptInterface
    public String pairResult() { return pairRes; }

    /* ---------- синхронизация (Sync.java) ---------- */
    @JavascriptInterface
    public String syncState() { return Sync.state(ctx).toString(); }

    @JavascriptInterface
    public void syncSet(String json) { Sync.setCfg(ctx, json); }

    @JavascriptInterface
    public void syncStart() { Sync.startAsync(ctx, true); }

    /** Автоматическая синхронизация (вернулся домой): молча, только по Wi-Fi. */
    @JavascriptInterface
    public void syncAuto() { if (Sync.cfg(ctx).optBoolean("auto", true)) Sync.startAsync(ctx, false); }

    @JavascriptInterface
    public void syncCancel() { Sync.cancel(); }

    /** ♥ без связи с ПК: отправится при следующей синхронизации. */
    @JavascriptInterface
    public void favLater(String id, boolean on) { Sync.favLater(ctx, id, on); }

    /** Разрешение читать музыку на телефоне (для загрузки её на ПК). */
    @JavascriptInterface
    public void askAudioPerm() {
        MainActivity a = MainActivity.inst;
        if (a != null) a.runOnUiThread(a::askAudioPerm);
    }

    @JavascriptInterface
    public String takeLink() { String l = pendingLink; pendingLink = ""; return l; }

    @JavascriptInterface
    public void unpair() { Conn.unpair(ctx); }

    /** Качество потока: auto | orig | 192 | 128 | 64. */
    @JavascriptInterface
    public void setQuality(String q) {
        if (q != null && q.matches("auto|orig|192|128|96|64")) prefs(ctx).edit().putString("q", q).apply();
    }

    /* ---------- поиск ПК в сети ---------- */
    @JavascriptInterface
    public void discoverStart() {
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
    }

    /** "" пока идёт поиск, "none" если не найден, иначе адрес. */
    @JavascriptInterface
    public String discoverResult() { return found; }

    /* ---------- плеер ---------- */
    private void send(String action) {
        Intent i = new Intent(ctx, PlayerService.class).setAction(action);
        try { ctx.startForegroundService(i); } catch (Exception ignored) { }
    }

    @JavascriptInterface
    public void play(String queueJson, int index) {
        try {
            JSONArray q = new JSONArray(queueJson);
            if (q.length() == 0) return;
            PlayerService.pendingQueue = q;
            PlayerService.pendingIndex = Math.max(0, Math.min(index, q.length() - 1));
            send(PlayerService.A_PLAY);
        } catch (Exception ignored) { }
    }

    @JavascriptInterface
    public void toggle() { if (PlayerService.inst != null) send(PlayerService.A_TOGGLE); }

    @JavascriptInterface
    public void next() { if (PlayerService.inst != null) send(PlayerService.A_NEXT); }

    @JavascriptInterface
    public void prev() { if (PlayerService.inst != null) send(PlayerService.A_PREV); }

    @JavascriptInterface
    public void seek(int ms) {
        PlayerService s = PlayerService.inst;
        if (s != null) s.post(() -> s.seekTo(ms));
    }

    @JavascriptInterface
    public String state() {
        PlayerService s = PlayerService.inst;
        return s == null ? "{\"id\":null,\"pos\":0,\"dur\":0,\"playing\":false}" : s.stateJson();
    }

    /* ---------- эквалайзер ---------- */
    @JavascriptInterface
    public String eqInfo() { return Eq.info(ctx); }

    @JavascriptInterface
    public void eqSetBand(int band, int millibel) {
        prefs(ctx).edit().putInt("eq_l" + band, millibel).apply();
        applyEq();
    }

    @JavascriptInterface
    public void eqSetOn(boolean on) {
        prefs(ctx).edit().putBoolean("eq_on", on).apply();
        applyEq();
    }

    /* ---------- звук: переходы и выравнивание громкости ---------- */
    @JavascriptInterface
    public void sndSet(String json) {
        prefs(ctx).edit().putString("snd", json == null ? "{}" : json).apply();
        PlayerService s = PlayerService.inst;
        if (s != null) s.post(s::applySnd);
    }

    private void applyEq() {
        PlayerService s = PlayerService.inst;
        if (s != null) s.post(s::applyEq);
    }

    /* ---------- загрузки ---------- */
    @JavascriptInterface
    public void download(String id, String ext) { Downloads.start(ctx, server(ctx), id, ext); }

    @JavascriptInterface
    public String downloads() { return Downloads.json(ctx); }

    @JavascriptInterface
    public void deleteDownload(String id) { Downloads.delete(ctx, id); }

    /** Язык, выбранный в приложении ("" — как в системе): подписи уведомления плеера. */
    @JavascriptInterface
    public void setLang(String l) { prefs(ctx).edit().putString("lang", l == null ? "" : l).apply(); }
}
