package app.mymusic;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Скачивание треков в память приложения, чтобы они играли без связи с ПК. */
final class Downloads {
    private static final ExecutorService pool = Executors.newFixedThreadPool(2);
    static final ConcurrentHashMap<String, Integer> active = new ConcurrentHashMap<>();

    private Downloads() { }

    static File dir(Context c) {
        File base = c.getExternalFilesDir(null);
        if (base == null) base = c.getFilesDir();
        File d = new File(base, "music");
        d.mkdirs();
        return d;
    }

    private static boolean okId(String id) { return id != null && id.matches("[0-9a-f]{6,40}"); }

    /** Скачанный файл трека или null. */
    static File find(Context c, String id) {
        if (!okId(id)) return null;
        File[] fs = dir(c).listFiles();
        if (fs == null) return null;
        for (File f : fs) {
            String n = f.getName();
            if (n.startsWith(id + ".") && !n.endsWith(".part")) return f;
        }
        return null;
    }

    static void start(Context c, String base, String id, String ext) {
        if (!okId(id) || ext == null || !ext.matches("\\.[a-z0-9]{2,5}") || base == null || base.isEmpty()) return;
        if (find(c, id) != null || active.putIfAbsent(id, 0) != null) return;
        final File out = new File(dir(c), id + ext);
        final File part = new File(dir(c), id + ext + ".part");
        pool.execute(() -> {
            HttpURLConnection con = null;
            try {
                con = (HttpURLConnection) new URL(base + "/stream/" + id).openConnection();
                con.setConnectTimeout(8000);
                con.setReadTimeout(20000);
                long total = con.getContentLengthLong(), got = 0;
                try (InputStream in = con.getInputStream(); FileOutputStream fo = new FileOutputStream(part)) {
                    byte[] buf = new byte[64 * 1024];
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        fo.write(buf, 0, n);
                        got += n;
                        if (total > 0) active.put(id, (int) Math.min(99, got * 100 / total));
                    }
                }
                if (total > 0 && got != total) throw new java.io.IOException("обрыв");
                if (!part.renameTo(out)) throw new java.io.IOException("rename");
            } catch (Exception e) {
                part.delete();
            } finally {
                if (con != null) con.disconnect();
                active.remove(id);
            }
        });
    }

    static void delete(Context c, String id) {
        File f = find(c, id);
        if (f != null) f.delete();
    }

    static String json(Context c) {
        try {
            JSONArray done = new JSONArray();
            long bytes = 0;
            File[] fs = dir(c).listFiles();
            if (fs != null) {
                for (File f : fs) {
                    String n = f.getName();
                    int dot = n.indexOf('.');
                    if (dot > 0 && !n.endsWith(".part")) {
                        done.put(n.substring(0, dot));
                        bytes += f.length();
                    }
                }
            }
            JSONObject act = new JSONObject();
            for (java.util.Map.Entry<String, Integer> e : active.entrySet()) act.put(e.getKey(), e.getValue());
            return new JSONObject().put("done", done).put("active", act).put("bytes", bytes).toString();
        } catch (Exception e) {
            return "{\"done\":[],\"active\":{},\"bytes\":0}";
        }
    }
}
