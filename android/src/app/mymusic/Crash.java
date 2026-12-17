package app.mymusic;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Looper;

import java.io.PrintWriter;
import java.io.StringWriter;

/**
 * Сбои: запоминаем текст ошибки и показываем его при следующем запуске (с кнопкой «Скопировать»),
 * а ошибка в фоновом потоке больше не роняет всё приложение.
 */
final class Crash {
    private Crash() { }

    private static volatile Context app;
    private static volatile boolean installed = false;

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("crash", Context.MODE_PRIVATE); }

    static void install(Context c) {
        app = c.getApplicationContext();
        if (installed) return;
        installed = true;
        final Thread.UncaughtExceptionHandler def = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((t, e) -> {
            save(t, e, true);
            boolean main = t == Looper.getMainLooper().getThread();
            if (main && def != null) def.uncaughtException(t, e); // главный поток спасти нельзя
            // фоновый поток просто завершается, приложение работает дальше
        });
    }

    /** Ошибка, которую поймали сами (в мосте с интерфейсом и т. п.): запоминаем, но не падаем. */
    static void note(Throwable e) { save(Thread.currentThread(), e, false); }

    static void note(String what) {
        Context c = app;
        if (c == null) return;
        try { prefs(c).edit().putString("text", header() + what).commit(); } catch (Throwable ignored) { }
    }

    private static String header() {
        String v = "";
        try { v = app.getPackageManager().getPackageInfo(app.getPackageName(), 0).versionName; } catch (Throwable ignored) { }
        return "Supernova " + v + " · Android " + Build.VERSION.RELEASE + " (API " + Build.VERSION.SDK_INT + ") · "
                + Build.MANUFACTURER + " " + Build.MODEL + "\n";
    }

    private static void save(Thread t, Throwable e, boolean fatal) {
        Context c = app;
        if (c == null) return;
        try {
            StringWriter sw = new StringWriter();
            e.printStackTrace(new PrintWriter(sw));
            String s = header() + (fatal ? "uncaught" : "caught") + " in " + t.getName() + "\n" + sw;
            if (s.length() > 6000) s = s.substring(0, 6000);
            prefs(c).edit().putString("text", s).commit();
        } catch (Throwable ignored) { }
    }

    /** При запуске: если в прошлый раз был сбой, показать его текст. */
    static void showLast(Activity a) {
        try {
            final String s = prefs(a).getString("text", "");
            if (s.isEmpty()) return;
            prefs(a).edit().remove("text").apply();
            new AlertDialog.Builder(a)
                    .setTitle("В прошлый раз приложение споткнулось")
                    .setMessage("Скопируй этот текст и пришли его, чтобы ошибку исправили:\n\n" + s)
                    .setPositiveButton("Скопировать", (d, w) -> {
                        try {
                            ClipboardManager cm = (ClipboardManager) a.getSystemService(Context.CLIPBOARD_SERVICE);
                            cm.setPrimaryClip(ClipData.newPlainText("Supernova", s));
                        } catch (Throwable ignored) { }
                    })
                    .setNegativeButton("Закрыть", null)
                    .show();
        } catch (Throwable ignored) { }
    }
}
