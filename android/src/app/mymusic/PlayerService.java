package app.mymusic;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.graphics.drawable.Icon;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.MediaPlayer;
import android.media.audiofx.Equalizer;
import android.media.audiofx.LoudnessEnhancer;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/** Фоновый плеер: играет очередь, показывает уведомление с кнопками, считает прослушивания. */
public class PlayerService extends Service implements MediaPlayer.OnPreparedListener,
        MediaPlayer.OnCompletionListener, MediaPlayer.OnErrorListener, AudioManager.OnAudioFocusChangeListener {

    static final String A_PLAY = "play", A_TOGGLE = "toggle", A_NEXT = "next", A_PREV = "prev", A_STOP = "stop";
    private static final String CHANNEL = "player";

    static volatile PlayerService inst;
    static volatile JSONArray pendingQueue;
    static volatile int pendingIndex;

    private final Handler h = new Handler(Looper.getMainLooper());
    private MediaPlayer mp;      // играет сейчас
    private MediaPlayer nx;      // следующий трек (заранее) или затихающий при плавном переходе
    private int sid;             // общая аудиосессия обоих плееров: эквалайзер действует на оба
    private Equalizer eq;
    private LoudnessEnhancer boost;
    private MediaSession session;
    private AudioManager am;
    private AudioFocusRequest focusReq;
    private WifiManager.WifiLock wifiLock;

    private JSONArray queue = new JSONArray();
    private int index = -1, errors = 0;
    // поток оборвался (сменилась сеть: Wi-Fi → мобильный): ищем ПК заново и продолжаем с того же места
    private boolean streaming = false;
    private int lastPos = 0, resumeAt = 0;
    private String retryId = "";
    private long retryAt = 0;
    private volatile boolean prepared, wantPlay, counted, resumeOnFocus;
    private volatile int heardMs;   // сколько мс трека реально прозвучало (перемотка не в счёт)
    private volatile String curId = "", curTitle = "", curArtist = "", curAlbum = "";

    /* звук: плавный переход, без пауз, выравнивание громкости (настройки из Bridge.sndSet) */
    private int nxIdx = -1;               // какой трек очереди в nx
    private String nxBad = "";           // этот трек заранее не открылся — не пробуем снова
    private boolean nxReady, nxLinked;    // nx подготовлен; связан через setNextMediaPlayer (без пауз)
    private boolean fading;               // идёт crossfade: nx затихает, mp нарастает
    private long fadeStart;
    private int fadeMs;
    private String outId = "";
    private float xfSec = 0;            // как в Spotify: по умолчанию без наложения
    private boolean gapless = true, norm = true;
    private double target = -14;
    private static final double BOOST_DB = 6;   // запас усиления через LoudnessEnhancer для тихих треков
    private static final Map<String, double[]> louds = new ConcurrentHashMap<>();

    private final BroadcastReceiver noisy = new BroadcastReceiver() {
        @Override
        public void onReceive(Context c, Intent i) { pause(); } // выдернули наушники
    };

    private final Runnable ticker = new Runnable() {
        @Override
        public void run() {
            try { if (prepared && mp.isPlaying()) lastPos = mp.getCurrentPosition(); } catch (Exception ignored) { }
            try {
                if (prepared && mp.isPlaying() && !counted) {
                    int dur = mp.getDuration();
                    heardMs += 1000;
                    // засчитывается после 30 секунд реального прослушивания (короткий трек — 90% длины)
                    if (heardMs >= (dur > 0 ? Math.min(30000, dur * 9 / 10) : 30000)) {
                        counted = true;
                        report(curId);
                    }
                }
            } catch (Exception ignored) { }
            h.postDelayed(this, 1000);
        }
    };

    /** Трек доиграл: засчитываем, если его реально слушали (с запасом 2 с на редкий тик), а не перемотали в конец. */
    private boolean heardEnough() {
        int dur = 0;
        try { dur = mp.getDuration(); } catch (Exception ignored) { }
        return heardMs + 2000 >= (dur > 0 ? Math.min(30000, dur * 9 / 10) : 30000);
    }

    void post(Runnable r) { h.post(r); }

    @Override
    public IBinder onBind(Intent i) { return null; }

    @Override
    public void onCreate() {
        super.onCreate();
        Crash.install(this);
        am = (AudioManager) getSystemService(AUDIO_SERVICE);
        NotificationManager nm = getSystemService(NotificationManager.class);
        NotificationChannel ch = new NotificationChannel(CHANNEL, Lang.t(this, Lang.CHANNEL), NotificationManager.IMPORTANCE_LOW);
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);

        mp = newPlayer();
        sid = mp.getAudioSessionId();
        nx = newPlayer();
        try { nx.setAudioSessionId(sid); } catch (Exception ignored) { }
        try {
            eq = new Equalizer(0, sid);
            Eq.apply(this, eq);
        } catch (Throwable t) { eq = null; }
        applySnd();

        WifiManager wm = (WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE);
        wifiLock = wm.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "mymusic:stream");
        wifiLock.setReferenceCounted(false);

        session = new MediaSession(this, "mymusic");
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { resume(); }
            @Override public void onPause() { pause(); }
            @Override public void onSkipToNext() { next(); }
            @Override public void onSkipToPrevious() { prev(); }
            @Override public void onSeekTo(long pos) { seekTo((int) pos); }
            @Override public void onStop() { pause(); }
        });
        session.setActive(true);

        IntentFilter f = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(noisy, f, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(noisy, f);

        h.postDelayed(ticker, 1000);
        h.postDelayed(xfTick, 100);
        inst = this;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String a = intent == null ? null : intent.getAction();
        if (A_PLAY.equals(a) && pendingQueue != null) {
            queue = pendingQueue;
            pendingQueue = null;
            foreground();
            try { playIndex(pendingIndex); } catch (Throwable t) { Crash.note(t); }
            return START_NOT_STICKY;
        }
        foreground(); // сервис, запущенный как foreground, обязан быстро показать уведомление
        try {
            if (A_TOGGLE.equals(a)) { if (isPlaying() || (wantPlay && !prepared)) pause(); else resume(); }
            else if (A_NEXT.equals(a)) next();
            else if (A_PREV.equals(a)) prev();
            else if (A_STOP.equals(a) || queue.length() == 0) { stopForeground(true); stopSelf(); }
            else update();
        } catch (Throwable t) { Crash.note(t); }
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        inst = null;
        h.removeCallbacksAndMessages(null);
        try { unregisterReceiver(noisy); } catch (Exception ignored) { }
        try { if (eq != null) eq.release(); } catch (Exception ignored) { }
        try { if (boost != null) boost.release(); } catch (Exception ignored) { }
        try { mp.release(); } catch (Exception ignored) { }
        try { nx.release(); } catch (Exception ignored) { }
        try { session.release(); } catch (Exception ignored) { }
        try { if (wifiLock.isHeld()) wifiLock.release(); } catch (Exception ignored) { }
        abandonFocus();
        super.onDestroy();
    }

    /* ---------- управление ---------- */
    private boolean isPlaying() {
        try { return prepared && mp.isPlaying(); } catch (Exception e) { return false; }
    }

    private void playIndex(int i) {
        if (queue.length() == 0) return;
        index = ((i % queue.length()) + queue.length()) % queue.length();
        JSONObject t = queue.optJSONObject(index);
        if (t == null) return;
        curId = t.optString("id");
        lastPos = 0;
        curTitle = t.optString("title");
        curArtist = t.optString("artist");
        curAlbum = t.optString("album");
        prepared = false;
        counted = false; heardMs = 0;
        wantPlay = true;
        dropNext();
        try {
            mp.reset();
            try { mp.setAudioSessionId(sid); } catch (Exception ignored) { }
            mp.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build());
            File local = Downloads.find(this, curId);
            streaming = false;
            if (local != null) {
                mp.setDataSource(local.getPath());
                if (wifiLock.isHeld()) wifiLock.release();
            } else {
                mp.setDataSource(Conn.streamUrl(this, curId));
                streaming = true;
                wifiLock.acquire();
            }
            requestFocus();
            mp.prepareAsync();
        } catch (Exception e) {
            onError(mp, 0, 0);
            return;
        }
        update();
    }

    @Override
    public void onPrepared(MediaPlayer m) {
        if (m != mp) {                       // подготовился следующий трек
            nxReady = true;
            m.setVolume(0, 0);
            if (xfSec < 1 && gapless) {
                float v = vol(nxId());
                m.setVolume(v, v);
                try { mp.setNextMediaPlayer(m); nxLinked = true; } catch (Exception e) { nxLinked = false; }
            }
            return;
        }
        prepared = true;
        errors = 0;
        if (resumeAt > 0) { try { m.seekTo(resumeAt); } catch (Exception ignored) { } resumeAt = 0; }
        float v = vol(curId);
        m.setVolume(v, v);
        if (wantPlay) m.start();
        update();
        fetchLoud(curId);
    }

    @Override
    public void onCompletion(MediaPlayer m) {
        if (m != mp) { if (fading) endFade(); return; }   // доиграл затихающий трек
        if (!prepared) return;
        if (!counted && heardEnough()) { counted = true; report(curId); }
        if (nxLinked && nxReady && nxIdx == (index + 1) % queue.length()) {
            // следующий уже заиграл сам, без паузы: просто меняем плееры местами
            MediaPlayer old = mp; mp = nx; nx = old;
            setCurrent(nxIdx);
            prepared = true;
            nxReady = false; nxLinked = false; nxIdx = -1;
            try { nx.reset(); nx.setAudioSessionId(sid); } catch (Exception ignored) { }
            update();
            return;
        }
        playIndex(index + 1);
    }

    @Override
    public boolean onError(MediaPlayer m, int what, int extra) {
        if (m != mp) {                       // следующий не открылся — откроем обычным путём, когда дойдём
            if (fading) { endFade(); return true; }
            nxBad = nxId();
            dropNext();
            return true;
        }
        prepared = false;
        if (streaming && wantPlay && (!curId.equals(retryId) || System.currentTimeMillis() - retryAt > 30000)) {
            retryId = curId;
            retryAt = System.currentTimeMillis();
            final int at = lastPos;
            final String id = curId;
            final Context c = getApplicationContext();
            new Thread(() -> {
                Conn.probe(c);
                h.post(() -> { if (id.equals(curId)) { resumeAt = at; playIndex(index); } });
            }).start();
            return true;
        }
        errors++;
        // трек не открылся: пробуем следующий, но не бесконечно
        if (errors <= Math.min(queue.length() - 1, 3)) h.postDelayed(() -> playIndex(index + 1), 500);
        else { wantPlay = false; update(); }
        return true;
    }

    private void resume() {
        if (queue.length() == 0) return;
        wantPlay = true;
        if (prepared) {
            requestFocus();
            try { mp.start(); } catch (Exception ignored) { }
        } else if (index >= 0 && errors > 0) {
            errors = 0;
            playIndex(index);
            return;
        }
        update();
    }

    private void pause() {
        wantPlay = false;
        if (fading) endFade();
        try { if (prepared && mp.isPlaying()) mp.pause(); } catch (Exception ignored) { }
        update();
    }

    private void next() { errors = 0; playIndex(index + 1); }

    private void prev() {
        errors = 0;
        try {
            if (prepared && mp.getCurrentPosition() > 4000) { mp.seekTo(0); counted = false; heardMs = 0; update(); return; }
        } catch (Exception ignored) { }
        playIndex(index - 1);
    }

    void seekTo(int ms) {
        try { if (prepared) { if (ms < 1000) { counted = false; heardMs = 0; } mp.seekTo(ms); update(); } } catch (Exception ignored) { }
    }

    void applyEq() { Eq.apply(this, eq); }

    /* ---------- звук: плавные переходы и выравнивание громкости ---------- */
    private MediaPlayer newPlayer() {
        MediaPlayer p = new MediaPlayer();
        p.setWakeMode(getApplicationContext(), PowerManager.PARTIAL_WAKE_LOCK);
        p.setOnPreparedListener(this);
        p.setOnCompletionListener(this);
        p.setOnErrorListener(this);
        return p;
    }

    /** Перечитывает настройки звука (их пишет интерфейс через Bridge.sndSet). */
    void applySnd() {
        try {
            JSONObject o = new JSONObject(Bridge.prefs(this).getString("snd", "{}"));
            xfSec = (float) Math.max(0, Math.min(12, o.optDouble("xf", 0)));
            gapless = o.optBoolean("gapless", true);
            norm = o.optBoolean("norm", true);
            String l = o.optString("lvl", "normal");
            target = "quiet".equals(l) ? -19 : "loud".equals(l) ? -11 : -14;
        } catch (Exception ignored) { }
        try {
            if (norm && boost == null) boost = new LoudnessEnhancer(sid);
            if (boost != null) { boost.setTargetGain(norm ? (int) (BOOST_DB * 100) : 0); boost.setEnabled(norm); }
        } catch (Throwable t) { boost = null; }
        if (xfSec >= 1 || !gapless) { try { mp.setNextMediaPlayer(null); } catch (Exception ignored) { } nxLinked = false; }
        if (!fading) {
            try { float v = vol(curId); mp.setVolume(v, v); } catch (Exception ignored) { }
        }
    }

    /** Громкость плеера 0..1 для трека: выравнивание к целевому уровню, без перегруза. */
    private float vol(String id) {
        if (!norm || id == null || id.isEmpty()) return 1f;
        double[] l = louds.get(id);
        double lufs = l != null ? l[0] : -10, peak = l != null && l[1] > 0 ? l[1] : 1;
        double g = Math.min(target - lufs, -20 * Math.log10(peak) - 1);
        g = Math.max(-20, Math.min(12, g)) - (boost != null ? BOOST_DB : 0);
        return (float) Math.max(0.01, Math.min(1, Math.pow(10, g / 20)));
    }

    /** Узнаёт у ПК громкость трека (из тегов или замера); пока не знаем — как у типичного трека. */
    private void fetchLoud(final String id) {
        if ((!norm && xfSec < 1) || id == null || id.isEmpty() || louds.containsKey(id)) return;
        final String base = Bridge.server(this);
        if (base == null || base.isEmpty()) return;
        new Thread(() -> {
            HttpURLConnection con = null;
            try {
                con = (HttpURLConnection) new URL(base + "/api/loud/" + id).openConnection();
                con.setConnectTimeout(3000);
                con.setReadTimeout(3000);
                if (con.getResponseCode() != 200) return;
                java.io.InputStream in = con.getInputStream();
                java.io.ByteArrayOutputStream b = new java.io.ByteArrayOutputStream();
                byte[] buf = new byte[1024];
                for (int n; (n = in.read(buf)) > 0; ) b.write(buf, 0, n);
                JSONObject o = new JSONObject(b.toString("UTF-8"));
                if (o.has("lufs") && o.optInt("err", 0) == 0) {
                    louds.put(id, new double[]{o.getDouble("lufs"), o.optDouble("peak", 0), o.optDouble("dur", 0)});
                    h.post(() -> {
                        try {
                            if (!fading && id.equals(curId) && prepared) { float v = vol(id); mp.setVolume(v, v); }
                            else if (nxReady && id.equals(nxId()) && nxLinked) { float v = vol(id); nx.setVolume(v, v); }
                        } catch (Exception ignored) { }
                    });
                }
            } catch (Exception ignored) {
            } finally {
                if (con != null) con.disconnect();
            }
        }).start();
    }

    private String nxId() {
        if (nxIdx < 0 || queue.length() == 0) return "";
        JSONObject t = queue.optJSONObject(nxIdx % queue.length());
        return t == null ? "" : t.optString("id");
    }

    private void setCurrent(int i) {
        index = i;
        JSONObject t = queue.optJSONObject(i);
        if (t == null) return;
        curId = t.optString("id");
        lastPos = 0;
        streaming = Downloads.find(this, curId) == null;
        curTitle = t.optString("title");
        curArtist = t.optString("artist");
        curAlbum = t.optString("album");
        counted = false; heardMs = 0;
    }

    /** Гасит второй плеер: обрывает переход и забывает подготовленный следующий трек. */
    private void dropNext() {
        fading = false;
        try { mp.setNextMediaPlayer(null); } catch (Exception ignored) { }
        try { nx.reset(); nx.setAudioSessionId(sid); } catch (Exception ignored) { }
        nxReady = false; nxLinked = false; nxIdx = -1;
    }

    private void endFade() {
        fading = false;
        try { nx.pause(); } catch (Exception ignored) { }
        try { nx.reset(); nx.setAudioSessionId(sid); } catch (Exception ignored) { }
        nxReady = false; nxIdx = -1;
        try { float v = vol(curId); mp.setVolume(v, v); } catch (Exception ignored) { }
    }

    /** Заранее открывает следующий трек во втором плеере. */
    private void preloadNext(int i) {
        JSONObject t = queue.optJSONObject(i);
        if (t == null) return;
        String id = t.optString("id");
        try {
            nx.reset();
            nx.setAudioSessionId(sid);
            nx.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build());
            File local = Downloads.find(this, id);
            if (local != null) nx.setDataSource(local.getPath());
            else nx.setDataSource(Conn.streamUrl(this, id));
            nxIdx = i; nxReady = false; nxLinked = false;
            nx.prepareAsync();
            fetchLoud(id);
        } catch (Exception e) {
            nxIdx = -1;
            try { nx.reset(); nx.setAudioSessionId(sid); } catch (Exception ignored) { }
        }
    }

    // Следит за концом трека: подгружает следующий, запускает плавный переход и ведёт громкость.
    private final Runnable xfTick = new Runnable() {
        @Override
        public void run() {
            try { stepXf(); } catch (Exception ignored) { }
            h.postDelayed(this, fading ? 40 : 100);
        }
    };

    private void stepXf() {
        if (fading) {
            float x = Math.min(1f, (SystemClock.elapsedRealtime() - fadeStart) / (float) fadeMs);
            float vin = (float) Math.sin(x * Math.PI / 2) * vol(curId), vout = (float) Math.cos(x * Math.PI / 2) * vol(outId);
            mp.setVolume(vin, vin);
            nx.setVolume(vout, vout);
            if (x >= 1) endFade();
            return;
        }
        if (!prepared || !wantPlay || queue.length() < 2 || !mp.isPlaying()) return;
        int dur = mp.getDuration(), pos = mp.getCurrentPosition();
        if (dur <= 0) return;
        // У mp3 с переменным битрейтом плеер может ошибаться в длительности: переход считаем
        // только от настоящей (её меряет ПК). Не знаем её — переход не начинаем, трек доиграет до конца.
        double[] l = louds.get(curId);
        int realDur = l != null && l.length > 2 && l[2] > 0 ? (int) (l[2] * 1000) : 0;
        if (realDur > 0) dur = realDur;
        int xf = (int) Math.min(xfSec * 1000, dur / 3f), rem = dur - pos, ni = (index + 1) % queue.length();
        if (rem < xf + 15000 && nxIdx != ni && !nxBad.equals(queue.optJSONObject(ni) == null ? "" : queue.optJSONObject(ni).optString("id"))) preloadNext(ni);
        if (realDur > 0 && xf >= 1000 && rem <= xf && nxReady && nxIdx == ni) {
            // плавный переход: старый трек уходит в nx и затихает, новый нарастает
            if (!counted && heardEnough()) { counted = true; report(curId); }
            outId = curId;
            MediaPlayer old = mp; mp = nx; nx = old;
            setCurrent(ni);
            prepared = true;
            nxReady = false; nxLinked = false; nxIdx = -1;
            fading = true;
            fadeStart = SystemClock.elapsedRealtime();
            fadeMs = Math.max(1000, rem);
            mp.setVolume(0, 0);
            mp.start();
            update();
        }
    }

    String stateJson() {
        int pos = 0, dur = 0;
        boolean playing = false;
        try {
            if (prepared) { pos = mp.getCurrentPosition(); dur = mp.getDuration(); playing = mp.isPlaying(); }
        } catch (Exception ignored) { }
        try {
            return new JSONObject().put("id", curId.isEmpty() ? JSONObject.NULL : curId)
                    .put("title", curTitle).put("artist", curArtist)
                    .put("pos", pos / 1000.0).put("dur", Math.max(0, dur) / 1000.0)
                    .put("playing", playing || (wantPlay && !prepared)).toString();
        } catch (Exception e) {
            return "{\"id\":null,\"pos\":0,\"dur\":0,\"playing\":false}";
        }
    }

    /* ---------- звуковой фокус ---------- */
    private void requestFocus() {
        if (focusReq == null) {
            focusReq = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                    .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
                    .setOnAudioFocusChangeListener(this, h).build();
        }
        am.requestAudioFocus(focusReq);
    }

    private void abandonFocus() {
        if (focusReq != null) am.abandonAudioFocusRequest(focusReq);
    }

    @Override
    public void onAudioFocusChange(int change) {
        if (change == AudioManager.AUDIOFOCUS_LOSS) { resumeOnFocus = false; pause(); }
        else if (change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) { resumeOnFocus = isPlaying(); pause(); }
        else if (change == AudioManager.AUDIOFOCUS_GAIN && resumeOnFocus) { resumeOnFocus = false; resume(); }
    }

    /* ---------- уведомление и шторка ---------- */
    private PendingIntent pi(String action, int code) {
        Intent i = new Intent(this, PlayerService.class).setAction(action);
        return PendingIntent.getService(this, code, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private Notification.Action act(int icon, String title, String action, int code) {
        return new Notification.Action.Builder(Icon.createWithResource(this, icon), title, pi(action, code)).build();
    }

    private Notification build() {
        boolean playing = isPlaying() || (wantPlay && !prepared);
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new Notification.Builder(this, CHANNEL)
                .setSmallIcon(android.R.drawable.ic_media_play)
                .setContentTitle(curTitle.isEmpty() ? Lang.t(this, Lang.APP) : curTitle)
                .setContentText(curArtist)
                .setContentIntent(open)
                .setDeleteIntent(pi(A_STOP, 4))
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setOngoing(playing)
                .addAction(act(android.R.drawable.ic_media_previous, Lang.t(this, Lang.PREV), A_PREV, 1))
                .addAction(act(playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
                        playing ? Lang.t(this, Lang.PAUSE) : Lang.t(this, Lang.PLAY), A_TOGGLE, 2))
                .addAction(act(android.R.drawable.ic_media_next, Lang.t(this, Lang.NEXT), A_NEXT, 3))
                .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken())
                        .setShowActionsInCompactView(0, 1, 2))
                .build();
    }

    private void foreground() {
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(1, build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            else startForeground(1, build());
        } catch (Exception ignored) { }
    }

    /** Обновляет шторку, экран блокировки и уведомление под текущее состояние. */
    private void update() {
        boolean playing = isPlaying() || (wantPlay && !prepared);
        int pos = 0, dur = 0;
        try { if (prepared) { pos = mp.getCurrentPosition(); dur = mp.getDuration(); } } catch (Exception ignored) { }
        try {
            session.setMetadata(new MediaMetadata.Builder()
                    .putString(MediaMetadata.METADATA_KEY_TITLE, curTitle)
                    .putString(MediaMetadata.METADATA_KEY_ARTIST, curArtist)
                    .putString(MediaMetadata.METADATA_KEY_ALBUM, curAlbum)
                    .putLong(MediaMetadata.METADATA_KEY_DURATION, dur > 0 ? dur : -1).build());
            session.setPlaybackState(new PlaybackState.Builder()
                    .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE
                            | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS
                            | PlaybackState.ACTION_SEEK_TO | PlaybackState.ACTION_STOP)
                    .setState(!prepared && wantPlay ? PlaybackState.STATE_BUFFERING
                                    : playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                            pos, playing && prepared ? 1f : 0f, SystemClock.elapsedRealtime()).build());
        } catch (Exception ignored) { }
        if (playing) foreground();
        else {
            // на паузе уведомление можно смахнуть: это остановит плеер
            try {
                stopForeground(false);
                getSystemService(NotificationManager.class).notify(1, build());
            } catch (Exception ignored) { }
            try { if (wifiLock.isHeld()) wifiLock.release(); } catch (Exception ignored) { }
        }
    }

    /* ---------- счётчик прослушиваний ---------- */
    private void report(final String id) {
        if (id == null || id.isEmpty()) return;
        final Context c = getApplicationContext();
        new Thread(() -> {
            synchronized (PlayerService.class) {
                SharedPreferences p = Bridge.prefs(c);
                // то, что не удалось отправить раньше (слушал без связи), досылаем вместе с новым
                String all = (p.getString("pending", "") + "," + id).replaceAll("^,+", "");
                StringBuilder left = new StringBuilder();
                boolean down = false;
                for (String x : all.split(",")) {
                    if (x.isEmpty()) continue;
                    if (down || !postPlay(Bridge.server(c), x)) {
                        down = true;
                        if (left.length() > 0) left.append(',');
                        left.append(x);
                    }
                }
                p.edit().putString("pending", left.toString()).apply();
            }
        }).start();
    }

    private static boolean postPlay(String base, String id) {
        if (base == null || base.isEmpty()) return false;
        HttpURLConnection con = null;
        try {
            con = (HttpURLConnection) new URL(base + "/api/play/" + id).openConnection();
            con.setRequestMethod("POST");
            con.setConnectTimeout(3000);
            con.setReadTimeout(3000);
            con.setDoOutput(true);
            con.setFixedLengthStreamingMode(0);
            con.getOutputStream().close();
            int code = con.getResponseCode();
            return code == 200 || code == 404; // 404: трека больше нет, не держим в очереди
        } catch (Exception e) {
            return false;
        } finally {
            if (con != null) con.disconnect();
        }
    }
}
