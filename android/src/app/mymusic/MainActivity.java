package app.mymusic;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.content.Intent;
import android.graphics.Color;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** Экран приложения: интерфейс в WebView, звук и загрузки в нативной части. */
public class MainActivity extends Activity {
    private WebView web;
    static volatile MainActivity inst;
    private ConnectivityManager.NetworkCallback netCb;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        Crash.install(this);
        web = makeWeb();
        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");
        try { takeLink(getIntent()); } catch (Throwable t) { Crash.note(t); }
        inst = this;
        Crash.showLast(this);
        try { SyncJob.schedule(this, Sync.cfg(this).optBoolean("auto", true)); } catch (Throwable t) { Crash.note(t); }
        startExtras();
    }

    /** Страница интерфейса. Если её процесс отрисовки упадёт, создаём заново, а не роняем приложение. */
    private int renderCrashes = 0;

    private WebView makeWeb() {
        WebView web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#101014"));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowUniversalAccessFromFileURLs(true); // страница из assets ходит на сервер в домашней сети
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean onRenderProcessGone(WebView view, android.webkit.RenderProcessGoneDetail d) {
                Crash.note("WebView renderer gone, crashed=" + (d != null && d.didCrash()));
                try {
                    if (view == MainActivity.this.web) {
                        MainActivity.this.web = null;
                        view.destroy();
                        if (++renderCrashes <= 3 && !isFinishing()) {
                            MainActivity.this.web = makeWeb();
                            setContentView(MainActivity.this.web);
                            MainActivity.this.web.loadUrl("file:///android_asset/index.html");
                        }
                    } else view.destroy();
                } catch (Throwable t) { Crash.note(t); }
                return true; // приложение не падает вместе со страницей
            }
        });
        web.setWebChromeClient(new WebChromeClient()); // нужен для confirm()
        web.addJavascriptInterface(new Bridge(getApplicationContext()), "Android");
        return web;
    }

    private void startExtras() {
        // сменилась сеть (ушёл из дома, включился Wi-Fi) — интерфейс заново выбирает адрес ПК
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
            netCb = new ConnectivityManager.NetworkCallback() {
                private long last = 0;
                @Override public void onAvailable(Network n) { ping(); }
                @Override public void onLost(Network n) { ping(); }
                private void ping() {
                    long now = System.currentTimeMillis();
                    if (now - last < 1500) return;
                    last = now;
                    js("window.onNetChange && window.onNetChange()", 1200);
                }
            };
            cm.registerDefaultNetworkCallback(netCb);
        } catch (Throwable ignored) { netCb = null; }

        try {
            if (Build.VERSION.SDK_INT >= 33
                    && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
            }
        } catch (Throwable t) { Crash.note(t); }
    }

    void askAudioPerm() {
        String p = Build.VERSION.SDK_INT >= 33 ? Manifest.permission.READ_MEDIA_AUDIO : Manifest.permission.READ_EXTERNAL_STORAGE;
        try {
            if (checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) requestPermissions(new String[]{p}, 2);
        } catch (Throwable t) { Crash.note(t); }
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] res) {
        super.onRequestPermissionsResult(code, perms, res);
        if (code == 2) js("window.onAudioPerm && window.onAudioPerm()", 0);
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        try { if (takeLink(i)) js("window.onPairLink && window.onPairLink()", 0); } catch (Throwable t) { Crash.note(t); }
    }

    /** QR с экрана ПК, открытый камерой телефона: mymusic://pair?... */
    private boolean takeLink(Intent i) {
        Uri u = i == null ? null : i.getData();
        if (u == null || !"mymusic".equals(u.getScheme())) return false;
        Bridge.pendingLink = u.toString();
        return true;
    }

    @Override
    protected void onResume() {
        super.onResume();
        js("window.onAppResume && window.onAppResume()", 0);
    }

    /** Вызов JavaScript страницы; безопасно, даже если страница пересоздаётся. */
    private void js(String code, long delay) {
        Runnable r = () -> {
            try { if (web != null) web.evaluateJavascript(code, null); } catch (Throwable t) { Crash.note(t); }
        };
        try {
            if (delay > 0) new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(r, delay);
            else runOnUiThread(r);
        } catch (Throwable ignored) { }
    }

    @Override
    public void onBackPressed() {
        final WebView w = web;
        if (w == null) { moveTaskToBack(true); return; }
        try {
            w.evaluateJavascript("(function(){try{return !!(window.mobBack&&window.mobBack());}catch(e){return false;}})()",
                new android.webkit.ValueCallback<String>() {
                    @Override public void onReceiveValue(String v) { if (!"true".equals(v)) moveTaskToBack(true); }
                });
        } catch (Throwable t) { moveTaskToBack(true); }
    }

    /** Лёгкая вибрация-отклик для мобильного интерфейса (Android.haptic()). */
    void haptic() {
        final WebView w = web;
        if (w == null) return;
        runOnUiThread(new Runnable() {
            @Override public void run() {
                try { w.performHapticFeedback(android.view.HapticFeedbackConstants.KEYBOARD_TAP); } catch (Throwable ignored) { }
            }
        });
    }

    @Override
    protected void onDestroy() {
        if (inst == this) inst = null;
        if (netCb != null) {
            try { ((ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE)).unregisterNetworkCallback(netCb); } catch (Exception ignored) { }
        }
        try { if (web != null) web.destroy(); } catch (Throwable ignored) { }
        super.onDestroy();
    }
}
