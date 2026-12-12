package app.mymusic;

import android.content.Context;

import java.util.Locale;

/** Подписи уведомления плеера на языке, выбранном в приложении (или системном). */
final class Lang {
    private Lang() { }

    // Моя музыка, Плеер (канал уведомлений), Назад, Пауза, Играть, Вперёд
    private static final String[][] S = {
        {"ru", "Моя музыка", "Плеер", "Назад", "Пауза", "Играть", "Вперёд"},
        {"uk", "Моя музика", "Плеєр", "Назад", "Пауза", "Грати", "Вперед"},
        {"en", "My Music", "Player", "Previous", "Pause", "Play", "Next"},
        {"de", "Meine Musik", "Player", "Zurück", "Pause", "Abspielen", "Weiter"},
        {"es", "Mi música", "Reproductor", "Anterior", "Pausa", "Reproducir", "Siguiente"},
        {"fr", "Ma musique", "Lecteur", "Précédent", "Pause", "Lire", "Suivant"},
        {"it", "La mia musica", "Player", "Precedente", "Pausa", "Riproduci", "Successivo"},
        {"pt", "Minha música", "Player", "Anterior", "Pausar", "Tocar", "Próxima"},
        {"pl", "Moja muzyka", "Odtwarzacz", "Poprzedni", "Pauza", "Odtwórz", "Następny"},
        {"tr", "Müziğim", "Oynatıcı", "Önceki", "Duraklat", "Çal", "Sonraki"},
        {"zh", "我的音乐", "播放器", "上一首", "暂停", "播放", "下一首"},
        {"ja", "マイミュージック", "プレーヤー", "前へ", "一時停止", "再生", "次へ"},
    };
    static final int APP = 1, CHANNEL = 2, PREV = 3, PAUSE = 4, PLAY = 5, NEXT = 6;

    static String code(Context c) {
        String l = Bridge.prefs(c).getString("lang", "");
        if (l == null || l.isEmpty()) l = Locale.getDefault().getLanguage();
        if ("be".equals(l) || "kk".equals(l) || "ky".equals(l) || "uz".equals(l) || "tg".equals(l)) return "ru";
        for (String[] r : S) if (r[0].equals(l)) return l;
        return "en";
    }

    static String t(Context c, int i) {
        String l = code(c);
        for (String[] r : S) if (r[0].equals(l)) return r[i];
        return S[0][i];
    }
}
