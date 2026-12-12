package app.mymusic;

import android.content.Context;
import android.content.SharedPreferences;
import android.media.AudioManager;
import android.media.audiofx.Equalizer;

import org.json.JSONArray;
import org.json.JSONObject;

/** Juicy Audio: системный эквалайзер Android, настройки хранятся в приложении. */
final class Eq {
    private Eq() { }

    /** Частоты полос и пределы усиления; узнаём один раз и запоминаем. */
    private static JSONObject meta(Context c) throws Exception {
        SharedPreferences p = Bridge.prefs(c);
        String saved = p.getString("eq_meta", "");
        if (!saved.isEmpty()) return new JSONObject(saved);
        AudioManager am = (AudioManager) c.getSystemService(Context.AUDIO_SERVICE);
        Equalizer e = new Equalizer(0, am.generateAudioSessionId());
        try {
            JSONArray f = new JSONArray();
            for (short i = 0; i < e.getNumberOfBands(); i++) f.put(e.getCenterFreq(i) / 1000.0);
            short[] r = e.getBandLevelRange();
            JSONObject m = new JSONObject().put("f", f).put("min", r[0]).put("max", r[1]);
            p.edit().putString("eq_meta", m.toString()).apply();
            return m;
        } finally {
            e.release();
        }
    }

    static String info(Context c) {
        try {
            SharedPreferences p = Bridge.prefs(c);
            JSONObject m = meta(c);
            JSONArray f = m.getJSONArray("f"), bands = new JSONArray();
            for (int i = 0; i < f.length(); i++) {
                bands.put(new JSONObject().put("f", f.getDouble(i)).put("level", p.getInt("eq_l" + i, 0)));
            }
            return new JSONObject().put("on", p.getBoolean("eq_on", true))
                    .put("min", m.getInt("min")).put("max", m.getInt("max")).put("bands", bands).toString();
        } catch (Throwable t) {
            return "{\"on\":false,\"min\":-1500,\"max\":1500,\"bands\":[]}";
        }
    }

    /** Применяет сохранённые настройки к эквалайзеру плеера. */
    static void apply(Context c, Equalizer e) {
        if (e == null) return;
        try {
            SharedPreferences p = Bridge.prefs(c);
            short[] r = e.getBandLevelRange();
            for (short i = 0; i < e.getNumberOfBands(); i++) {
                int v = Math.max(r[0], Math.min(r[1], p.getInt("eq_l" + i, 0)));
                e.setBandLevel(i, (short) v);
            }
            e.setEnabled(p.getBoolean("eq_on", true));
        } catch (Throwable ignored) { }
    }
}
