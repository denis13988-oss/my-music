package app.mymusic;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URI;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import javax.net.ssl.HostnameVerifier;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

/**
 * Связь с ПК дома и вне дома.
 *
 * Телефон привязывается к ПК кодом (или QR) и получает ключ. Дальше адрес сервера всегда
 * содержит ключ: http://ПК:8090/k/КЛЮЧ — так ключ сам попадает во все запросы интерфейса,
 * в обложки и в поток для MediaPlayer.
 *
 * Дома ходим напрямую по Wi-Fi. Вне дома — на HTTPS-порт, который ПК сам открыл на роутере.
 * Сертификат там свой, поэтому проверяем его отпечаток (получен при привязке), а чтобы с ним
 * мог работать и MediaPlayer, запросы идут через маленький прокси на 127.0.0.1 внутри приложения.
 * Если домашний IP сменился, новый адрес ПК присылает через ntfy.sh в зашифрованном виде.
 */
final class Conn {
    private Conn() { }

    static final String LAN = "lan", REMOTE = "remote", NONE = "none";

    private static volatile String base = "";      // текущий адрес с ключом
    private static volatile String kind = NONE;
    private static volatile String target = "";    // куда смотрит прокси (https://ip:порт)
    private static volatile int proxyPort = 0;
    private static volatile long probedAt = 0;
    private static final Object probeLock = new Object();

    static SharedPreferences prefs(Context c) { return Bridge.prefs(c); }

    static boolean paired(Context c) { return prefs(c).getString("key", "").length() == 64; }

    static boolean noDiscover = false;   // для проверок вне телефона

    static String deviceName() {
        try { return (Build.MANUFACTURER + " " + Build.MODEL).trim(); } catch (Throwable t) { return "Телефон"; }
    }

    static String key(Context c) { return prefs(c).getString("key", ""); }

    /** Адрес сервера для интерфейса и плеера. Пока не проверили связь — последний удачный. */
    static String server(Context c) {
        if (!paired(c)) return prefs(c).getString("server", "");
        String b = base;
        if (!b.isEmpty()) return b;
        // приложение только запустилось: если в прошлый раз были дома — пробуем тот же адрес
        String last = prefs(c).getString("last_lan", "");
        if (!last.isEmpty()) return last + "/k/" + key(c);
        return "";
    }

    static String kind() { return kind; }

    /** Поток трека с учётом качества: дома оригинал, через мобильный интернет — сжатый. */
    static String streamUrl(Context c, String id) {
        String s = server(c);
        if (s.isEmpty()) return s;
        String q = prefs(c).getString("q", "auto");
        String br = "";
        if ("auto".equals(q)) {
            if (REMOTE.equals(kind) || metered(c)) br = "128";
        } else if (!"orig".equals(q)) br = q;
        return s + "/stream/" + id + (br.isEmpty() ? "" : "?br=" + br);
    }

    static boolean metered(Context c) {
        try {
            ConnectivityManager cm = (ConnectivityManager) c.getSystemService(Context.CONNECTIVITY_SERVICE);
            return cm != null && cm.isActiveNetworkMetered();
        } catch (Exception e) { return false; }
    }

    static JSONArray arr(Context c, String k) {
        try { return new JSONArray(prefs(c).getString(k, "[]")); } catch (Exception e) { return new JSONArray(); }
    }

    private static List<String> list(Context c, String k) {
        List<String> out = new ArrayList<>();
        JSONArray a = arr(c, k);
        for (int i = 0; i < a.length(); i++) { String s = a.optString(i); if (!s.isEmpty()) out.add(s); }
        return out;
    }

    private static void putList(Context c, String k, java.util.Collection<String> v) {
        JSONArray a = new JSONArray();
        for (String s : v) a.put(s);
        prefs(c).edit().putString(k, a.toString()).apply();
    }

    static JSONObject status(Context c) {
        JSONObject o = new JSONObject();
        try {
            o.put("paired", paired(c)).put("kind", kind).put("metered", metered(c))
                    .put("q", prefs(c).getString("q", "auto"))
                    .put("name", prefs(c).getString("pc_name", ""))
                    .put("lan", arr(c, "lan")).put("remote", arr(c, "remote"))
                    .put("target", target.isEmpty() ? (base.isEmpty() ? "" : base.replaceAll("/k/.*$", "")) : target)
                    .put("server", paired(c) ? "" : prefs(c).getString("server", ""))
                    .put("probed", probedAt).put("err", prefs(c).getString("conn_err", ""));
        } catch (Exception ignored) { }
        return o;
    }

    /* ---------- выбор адреса ---------- */

    /** Проверяет адреса и выбирает лучший: сначала домашний, потом внешний. Блокирует до ~8 с. */
    static JSONObject probe(Context c) {
        synchronized (probeLock) {
            try { probeLocked(c); } catch (Exception e) { kind = NONE; }
            probedAt = System.currentTimeMillis();
            return status(c);
        }
    }

    private static void probeLocked(Context c) throws Exception {
        if (!paired(c)) {
            String s = prefs(c).getString("server", "");
            kind = !s.isEmpty() && hello(s, 2000) ? LAN : NONE;
            return;
        }
        final String k = key(c);
        ExecutorService ex = Executors.newCachedThreadPool();
        try {
            // 1. дома: известные адреса + поиск по сети
            Future<List<String>> disc = ex.submit(() -> discover(1200));
            Future<JSONObject> rv = ex.submit(() -> rendezvous(c));
            Set<String> lan = new LinkedHashSet<>();
            String last = prefs(c).getString("last_lan", "");
            if (!last.isEmpty()) lan.add(last);
            lan.addAll(list(c, "lan"));
            String home = firstOk(ex, new ArrayList<>(lan), k, 1500, null);
            if (home == null) {
                List<String> found = disc.get(3, TimeUnit.SECONDS);
                found.removeAll(lan);
                if (!found.isEmpty()) {
                    home = firstOk(ex, found, k, 1500, null);
                    if (home != null) { lan.add(home); putList(c, "lan", lan); }
                }
            }
            if (home != null) {
                base = home + "/k/" + k; kind = LAN; target = "";
                prefs(c).edit().putString("last_lan", home).putString("conn_err", "").apply();
                refreshAddrs(c);
                return;
            }
            // 2. вне дома: известные внешние адреса, затем свежий адрес из канала ПК
            String pin = prefs(c).getString("pin", "");
            Set<String> remote = new LinkedHashSet<>(list(c, "remote"));
            String out = firstOk(ex, new ArrayList<>(remote), k, 4000, pin);
            if (out == null) {
                JSONObject m = null;
                try { m = rv.get(8, TimeUnit.SECONDS); } catch (Exception ignored) { }
                if (m != null) {
                    String np = m.optString("pin", "");
                    if (np.length() == 64 && !np.equals(pin)) { pin = np; prefs(c).edit().putString("pin", np).apply(); }
                    List<String> fresh = new ArrayList<>();
                    JSONArray a = m.optJSONArray("a");
                    for (int i = 0; a != null && i < a.length(); i++) if (!remote.contains(a.optString(i))) fresh.add(a.optString(i));
                    out = firstOk(ex, fresh, k, 4000, pin);
                    if (out != null) { remote.add(out); putList(c, "remote", remote); }
                }
            }
            if (out != null) {
                if (pinnedAddr(out)) {
                    startProxy(pin);
                    target = out;
                    base = "http://127.0.0.1:" + proxyPort + "/k/" + k;
                } else {
                    target = "";
                    // туннель Cloudflare (обычный HTTPS с настоящим сертификатом) или оверлейная сеть
                    base = out + "/k/" + k;
                }
                kind = REMOTE;
                prefs(c).edit().putString("conn_err", "").apply();
                refreshAddrs(c);
                return;
            }
            kind = NONE;
            prefs(c).edit().putString("conn_err", remote.isEmpty()
                    ? "Внешний адрес ПК пока неизвестен: открой приложение дома, в той же сети, что и ПК."
                    : "ПК не отвечает: он выключен, программа не запущена или нет интернета.").apply();
        } finally {
            ex.shutdownNow();
        }
    }

    /** Первый ответивший адрес из списка (в порядке списка). */
    private static String firstOk(ExecutorService ex, List<String> addrs, String k, int timeout, String pin) {
        if (addrs.isEmpty()) return null;
        List<Future<Boolean>> fs = new ArrayList<>();
        for (String a : addrs) {
            final String u = a + "/k/" + k;
            fs.add(ex.submit(() -> pinnedAddr(a) ? helloTLS(u, pin, timeout) : hello(u, timeout)));
        }
        for (int i = 0; i < fs.size(); i++) {
            try { if (fs.get(i).get(timeout + 1500, TimeUnit.MILLISECONDS)) return addrs.get(i); } catch (Exception ignored) { }
        }
        return null;
    }

    private static boolean isHello(HttpURLConnection con) throws Exception {
        if (con.getResponseCode() != 200) return false;
        try (InputStream in = con.getInputStream()) {
            return new String(readAll(in, 4096), StandardCharsets.UTF_8).contains("\"mymusic\"");
        }
    }

    static boolean hello(String b, int timeout) {
        HttpURLConnection con = null;
        try {
            con = (HttpURLConnection) new URL(b + "/api/hello").openConnection();
            con.setConnectTimeout(timeout);
            con.setReadTimeout(timeout);
            return isHello(con);
        } catch (Exception e) { return false; } finally { if (con != null) con.disconnect(); }
    }

    static boolean helloTLS(String b, String pin, int timeout) {
        if (pin == null || pin.length() != 64) return false;
        HttpsURLConnection con = null;
        try {
            con = (HttpsURLConnection) new URL(b + "/api/hello").openConnection();
            con.setSSLSocketFactory(pinned(pin));
            con.setHostnameVerifier(anyHost);
            con.setConnectTimeout(timeout);
            con.setReadTimeout(timeout);
            return isHello(con);
        } catch (Exception e) { return false; } finally { if (con != null) con.disconnect(); }
    }

    /** Свежие адреса ПК (могли смениться IP дома или внешний порт). */
    private static void refreshAddrs(Context c) {
        HttpURLConnection con = null;
        try {
            con = (HttpURLConnection) new URL(base + "/api/remote").openConnection();
            con.setConnectTimeout(4000);
            con.setReadTimeout(6000);
            if (con.getResponseCode() != 200) return;
            JSONObject o;
            try (InputStream in = con.getInputStream()) { o = new JSONObject(new String(readAll(in, 1 << 16), StandardCharsets.UTF_8)); }
            mergeAddrs(c, o);
            String pin = o.optString("pin", "");
            if (pin.length() == 64) prefs(c).edit().putString("pin", pin).apply();
        } catch (Exception ignored) {
        } finally { if (con != null) con.disconnect(); }
    }

    private static void mergeAddrs(Context c, JSONObject o) {
        for (String k : new String[]{"lan", "remote"}) {
            JSONArray a = o.optJSONArray(k);
            if (a == null) continue;
            Set<String> s = new LinkedHashSet<>();
            for (int i = 0; i < a.length(); i++) if (!a.optString(i).isEmpty()) s.add(a.optString(i));
            // старые внешние адреса оставляем в конце: вдруг новый ещё не открыт на роутере
            for (String x : list(c, k)) if (s.size() < 8) s.add(x);
            putList(c, k, s);
        }
    }

    /* ---------- привязка ---------- */

    /**
     * Привязка по коду. addrs — адреса, где искать ПК (из QR, введённые руками или найденные в сети).
     * Возвращает "ok" или текст ошибки.
     */
    static String pair(Context c, String code, List<String> lanAddrs, List<String> remoteAddrs, String pin) {
        code = code == null ? "" : code.replaceAll("[^0-9]", "");
        if (code.length() != 6) return "Код — 6 цифр с экрана ПК.";
        Set<String> lan = new LinkedHashSet<>(lanAddrs);
        if (lan.isEmpty() && remoteAddrs.isEmpty()) lan.addAll(discover(1500));
        if (lan.isEmpty() && remoteAddrs.isEmpty()) return "ПК не найден в сети. Телефон в том же Wi-Fi, программа на ПК запущена?";
        String body;
        try {
            body = new JSONObject().put("code", code).put("name", deviceName()).toString();
        } catch (Exception e) { return "ошибка"; }
        String lastErr = "ПК не отвечает.";
        List<String> all = new ArrayList<>(lan);
        all.addAll(remoteAddrs);
        for (String a : all) {
            HttpURLConnection con = null;
            try {
                con = (HttpURLConnection) new URL(a + "/api/pair").openConnection();
                if (pinnedAddr(a)) {
                    if (pin == null || pin.length() != 64) continue;     // без отпечатка к своему сертификату ПК не привязываемся
                    ((HttpsURLConnection) con).setSSLSocketFactory(pinned(pin));
                    ((HttpsURLConnection) con).setHostnameVerifier(anyHost);
                }
                con.setConnectTimeout(3000);
                con.setReadTimeout(8000);
                con.setRequestMethod("POST");
                con.setRequestProperty("Content-Type", "application/json");
                con.setDoOutput(true);
                try (OutputStream o = con.getOutputStream()) { o.write(body.getBytes(StandardCharsets.UTF_8)); }
                int rc = con.getResponseCode();
                InputStream in = rc < 400 ? con.getInputStream() : con.getErrorStream();
                JSONObject r = new JSONObject(new String(readAll(in, 1 << 16), StandardCharsets.UTF_8));
                if (rc != 200) { lastErr = r.optString("error", "ошибка " + rc); if (rc == 400 || rc == 403) break; continue; }
                String k = r.optString("key");
                if (k.length() != 64) { lastErr = "ПК ответил непонятно."; continue; }
                SharedPreferences.Editor e = prefs(c).edit()
                        .putString("key", k).putString("pin", r.optString("pin", pin == null ? "" : pin))
                        .putString("rv", r.optString("rv")).putString("rv_base", r.optString("rv_base"))
                        .putString("rv_topic", r.optString("rv_topic")).putString("conn_err", "");
                if (!a.startsWith("https://")) e.putString("last_lan", a);
                e.apply();
                mergeAddrs(c, r);
                Set<String> l = new LinkedHashSet<>(list(c, "lan"));
                if (!a.startsWith("https://")) l.add(a);
                putList(c, "lan", l);
                base = ""; kind = NONE;
                probe(c);
                return "ok";
            } catch (Exception ex) {
                lastErr = "Не достучался до ПК: " + a;
            } finally { if (con != null) con.disconnect(); }
        }
        return lastErr;
    }

    /** Разбирает ссылку из QR: mymusic://pair?c=код&l=ip:порт,…&r=https://…,…&p=отпечаток. */
    static String pairLink(Context c, String link) {
        try {
            URI u = new URI(link);
            if (!"mymusic".equals(u.getScheme())) return "Это не QR от Сверхновой.";
            String code = "", pin = "";
            List<String> lan = new ArrayList<>(), rem = new ArrayList<>();
            for (String kv : u.getRawQuery().split("&")) {
                int i = kv.indexOf('=');
                if (i < 0) continue;
                String k = kv.substring(0, i), v = java.net.URLDecoder.decode(kv.substring(i + 1), "UTF-8");
                switch (k) {
                    case "c": code = v; break;
                    case "p": pin = v; break;
                    case "l": for (String x : v.split(",")) if (!x.isEmpty()) lan.add(x.startsWith("http") ? x : "http://" + x); break;
                    case "r": for (String x : v.split(",")) if (!x.isEmpty()) rem.add(x); break;
                    default: break;
                }
            }
            return pair(c, code, lan, rem, pin);
        } catch (Exception e) {
            return "Не получилось прочитать QR.";
        }
    }

    static void unpair(Context c) {
        prefs(c).edit().remove("key").remove("pin").remove("rv").remove("rv_base").remove("rv_topic")
                .remove("lan").remove("remote").remove("last_lan").remove("conn_err").apply();
        base = ""; kind = NONE; target = "";
    }

    /* ---------- поиск ПК в домашней сети ---------- */

    static List<String> discover(int timeoutMs) {
        List<String> res = new ArrayList<>();
        if (noDiscover) return res;
        try (DatagramSocket sock = new DatagramSocket()) {
            sock.setBroadcast(true);
            sock.setSoTimeout(timeoutMs / 3);
            byte[] q = "MUSICSRV?".getBytes(StandardCharsets.UTF_8);
            List<InetAddress> targets = new ArrayList<>();
            targets.add(InetAddress.getByName("255.255.255.255"));
            try {
                for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                    if (!ni.isUp() || ni.isLoopback()) continue;
                    for (InterfaceAddress ia : ni.getInterfaceAddresses()) if (ia.getBroadcast() != null) targets.add(ia.getBroadcast());
                }
            } catch (Exception ignored) { }
            for (int attempt = 0; attempt < 3 && res.isEmpty(); attempt++) {
                for (InetAddress t : targets) {
                    try { sock.send(new DatagramPacket(q, q.length, t, 8091)); } catch (Exception ignored) { }
                }
                try {
                    byte[] buf = new byte[64];
                    DatagramPacket p = new DatagramPacket(buf, buf.length);
                    sock.receive(p);
                    String s = new String(buf, 0, p.getLength(), StandardCharsets.UTF_8).trim();
                    if (s.startsWith("MUSICSRV:")) {
                        String u = "http://" + p.getAddress().getHostAddress() + ":" + Integer.parseInt(s.substring(9));
                        if (!res.contains(u)) res.add(u);
                    }
                } catch (Exception ignored) { }
            }
        } catch (Exception ignored) { }
        return res;
    }

    /* ---------- адрес ПК через ntfy.sh (зашифрован общим секретом) ---------- */

    static JSONObject rendezvous(Context c) {
        String sec = prefs(c).getString("rv", ""), rb = prefs(c).getString("rv_base", ""), topic = prefs(c).getString("rv_topic", "");
        if (sec.isEmpty() || rb.isEmpty() || topic.isEmpty()) return null;
        HttpURLConnection con = null;
        try {
            con = (HttpURLConnection) new URL(rb + "/" + URLEncoder.encode(topic, "UTF-8") + "/json?poll=1&since=24h").openConnection();
            con.setConnectTimeout(5000);
            con.setReadTimeout(7000);
            if (con.getResponseCode() != 200) return null;
            String all;
            try (InputStream in = con.getInputStream()) { all = new String(readAll(in, 1 << 18), StandardCharsets.UTF_8); }
            JSONObject best = null;
            for (String line : all.split("\n")) {
                try {
                    JSONObject m = new JSONObject(line);
                    if (!"message".equals(m.optString("event", "message"))) continue;
                    JSONObject p = new JSONObject(open(sec, m.optString("message")));
                    if (best == null || p.optLong("t") > best.optLong("t")) best = p;
                } catch (Exception ignored) { }
            }
            return best;
        } catch (Exception e) {
            return null;
        } finally { if (con != null) con.disconnect(); }
    }

    static String open(String secret, String msg) throws Exception {
        byte[] b = android.util.Base64.decode(msg.trim(), android.util.Base64.DEFAULT);
        byte[] k = MessageDigest.getInstance("SHA-256").digest(("mymusic-key:" + secret).getBytes(StandardCharsets.UTF_8));
        Cipher ci = Cipher.getInstance("AES/GCM/NoPadding");
        ci.init(Cipher.DECRYPT_MODE, new SecretKeySpec(k, "AES"), new GCMParameterSpec(128, b, 0, 12));
        return new String(ci.doFinal(b, 12, b.length - 12), StandardCharsets.UTF_8);
    }

    /* ---------- TLS с проверкой отпечатка ---------- */

    /** https://IP:порт — свой сертификат ПК (проверяем отпечаток); https://имя — туннель с обычным сертификатом. */
    static boolean pinnedAddr(String a) {
        if (!a.startsWith("https://")) return false;
        try { String h = new URI(a).getHost(); return h != null && h.matches("[0-9.]+|\\[?[0-9a-fA-F:]+\\]?"); } catch (Exception e) { return true; }
    }

    static final HostnameVerifier anyHost = (h, s) -> true;   // имя не проверяем: проверяем сам сертификат

    static String sha256hex(byte[] b) throws Exception {
        byte[] d = MessageDigest.getInstance("SHA-256").digest(b);
        StringBuilder sb = new StringBuilder();
        for (byte x : d) sb.append(String.format("%02x", x & 0xff));
        return sb.toString();
    }

    static SSLSocketFactory pinned(final String pin) throws Exception {
        TrustManager tm = new X509TrustManager() {
            @Override public void checkClientTrusted(X509Certificate[] ch, String a) throws CertificateException { throw new CertificateException(); }
            @Override public void checkServerTrusted(X509Certificate[] ch, String a) throws CertificateException {
                try {
                    if (ch == null || ch.length == 0 || !sha256hex(ch[0].getEncoded()).equalsIgnoreCase(pin)) throw new CertificateException("чужой сертификат");
                } catch (CertificateException e) { throw e; } catch (Exception e) { throw new CertificateException(e); }
            }
            @Override public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
        };
        SSLContext ctx = SSLContext.getInstance("TLS");
        ctx.init(null, new TrustManager[]{tm}, null);
        return ctx.getSocketFactory();
    }

    /* ---------- прокси 127.0.0.1 → https://ПК ---------- */

    private static ServerSocket proxySock;
    private static volatile SSLSocketFactory proxyTls;
    private static volatile String proxyPin = "";

    private static synchronized void startProxy(String pin) throws Exception {
        if (!pin.equals(proxyPin) || proxyTls == null) { proxyTls = pinned(pin); proxyPin = pin; }
        if (proxySock != null && !proxySock.isClosed()) return;
        proxySock = new ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"));
        proxyPort = proxySock.getLocalPort();
        final ServerSocket ss = proxySock;
        Thread t = new Thread(() -> {
            while (!ss.isClosed()) {
                try {
                    Socket s = ss.accept();
                    new Thread(() -> relay(s), "mm-proxy").start();
                } catch (Exception ignored) { }
            }
        }, "mm-proxy-accept");
        t.setDaemon(true);
        t.start();
    }

    /** Одно соединение: читаем заголовки, меняем Host, просим закрыть после ответа и гоним байты. */
    private static void relay(Socket cl) {
        Socket up = null;
        try {
            cl.setSoTimeout(60000);
            InputStream ci = cl.getInputStream();
            OutputStream co = cl.getOutputStream();
            ByteArrayOutputStream head = new ByteArrayOutputStream();
            int st = 0, b;
            while (st < 4 && (b = ci.read()) != -1) {
                head.write(b);
                st = (b == '\r' && (st == 0 || st == 2)) || (b == '\n' && (st == 1 || st == 3)) ? st + 1 : (b == '\r' ? 1 : 0);
                if (head.size() > 65536) throw new Exception("big head");
            }
            if (st < 4) return;
            String tgt = target;
            if (tgt.isEmpty()) { co.write("HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".getBytes(StandardCharsets.US_ASCII)); return; }
            URI u = new URI(tgt);
            String[] lines = head.toString("ISO-8859-1").split("\r\n");
            StringBuilder out = new StringBuilder(lines[0]).append("\r\n");
            for (int i = 1; i < lines.length; i++) {
                String l = lines[i], lo = l.toLowerCase();
                if (l.isEmpty() || lo.startsWith("host:") || lo.startsWith("connection:") || lo.startsWith("keep-alive:") || lo.startsWith("proxy-")) continue;
                out.append(l).append("\r\n");
            }
            out.append("Host: ").append(u.getHost()).append(':').append(u.getPort()).append("\r\nConnection: close\r\n\r\n");
            Socket raw = new Socket();
            raw.connect(new InetSocketAddress(u.getHost(), u.getPort()), 8000);
            raw.setSoTimeout(60000);
            SSLSocket ssl = (SSLSocket) proxyTls.createSocket(raw, u.getHost(), u.getPort(), true);
            ssl.startHandshake();
            up = ssl;
            final OutputStream uo = up.getOutputStream();
            uo.write(out.toString().getBytes(StandardCharsets.ISO_8859_1));
            uo.flush();
            final Socket upF = up;
            Thread body = new Thread(() -> {       // тело запроса (POST), если есть
                byte[] buf = new byte[16384];
                int n;
                try { while ((n = ci.read(buf)) > 0) { uo.write(buf, 0, n); uo.flush(); } } catch (Exception ignored) { }
            }, "mm-proxy-body");
            body.setDaemon(true);
            body.start();
            InputStream ui = upF.getInputStream();
            byte[] buf = new byte[65536];
            int n;
            while ((n = ui.read(buf)) > 0) co.write(buf, 0, n);
            co.flush();
        } catch (Exception ignored) {
        } finally {
            try { if (up != null) up.close(); } catch (Exception ignored) { }
            try { cl.close(); } catch (Exception ignored) { }
        }
    }

    static byte[] readAll(InputStream in, int max) throws Exception {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) > 0) {
            b.write(buf, 0, n);
            if (b.size() > max) break;
        }
        return b.toByteArray();
    }
}
