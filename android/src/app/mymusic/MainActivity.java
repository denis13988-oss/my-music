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
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#101014"));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowUniversalAccessFromFileURLs(true); // страница из assets ходит на сервер в домашней сети
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        web.setWebViewClient(new WebViewClient());
        web.setWebChromeClient(new WebChromeClient()); // нужен для confirm()
        web.addJavascriptInterface(new Bridge(getApplicationContext()), "Android");
        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");
        takeLink(getIntent());
        inst = this;
        SyncJob.schedule(this, Sync.cfg(this).optBoolean("auto", true));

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
                    web.postDelayed(() -> web.evaluateJavascript("window.onNetChange && window.onNetChange()", null), 1200);
                }
            };
            cm.registerDefaultNetworkCallback(netCb);
        } catch (Exception ignored) { netCb = null; }

        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
        }
    }

    void askAudioPerm() {
        String p = Build.VERSION.SDK_INT >= 33 ? Manifest.permission.READ_MEDIA_AUDIO : Manifest.permission.READ_EXTERNAL_STORAGE;
        if (checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) requestPermissions(new String[]{p}, 2);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] res) {
        super.onRequestPermissionsResult(code, perms, res);
        if (code == 2) web.evaluateJavascript("window.onAudioPerm && window.onAudioPerm()", null);
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        if (takeLink(i)) web.evaluateJavascript("window.onPairLink && window.onPairLink()", null);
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
        web.evaluateJavascript("window.onAppResume && window.onAppResume()", null);
    }

    @Override
    public void onBackPressed() {
        moveTaskToBack(true); // музыка продолжает играть
    }

    @Override
    protected void onDestroy() {
        if (inst == this) inst = null;
        if (netCb != null) {
            try { ((ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE)).unregisterNetworkCallback(netCb); } catch (Exception ignored) { }
        }
        web.destroy();
        super.onDestroy();
    }
}
