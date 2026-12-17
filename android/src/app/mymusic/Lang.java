package app.mymusic;

import android.content.Context;

import java.util.Locale;

/** Подписи уведомления плеера на языке, выбранном в приложении (или системном). */
final class Lang {
    private Lang() { }

    // Название, Плеер (канал уведомлений), Назад, Пауза, Играть, Вперёд
    private static final String[][] S = {
        {"ru", "Сверхновая", "Плеер", "Назад", "Пауза", "Играть", "Вперёд"},
        {"uk", "Наднова", "Плеєр", "Назад", "Пауза", "Грати", "Вперед"},
        {"en", "Supernova", "Player", "Previous", "Pause", "Play", "Next"},
        {"de", "Supernova", "Player", "Zurück", "Pause", "Abspielen", "Weiter"},
        {"es", "Supernova", "Reproductor", "Anterior", "Pausa", "Reproducir", "Siguiente"},
        {"fr", "Supernova", "Lecteur", "Précédent", "Pause", "Lire", "Suivant"},
        {"it", "Supernova", "Player", "Precedente", "Pausa", "Riproduci", "Successivo"},
        {"pt", "Supernova", "Player", "Anterior", "Pausar", "Tocar", "Próxima"},
        {"pl", "Supernowa", "Odtwarzacz", "Poprzedni", "Pauza", "Odtwórz", "Następny"},
        {"tr", "Süpernova", "Oynatıcı", "Önceki", "Duraklat", "Çal", "Sonraki"},
        {"zh", "超新星", "播放器", "上一首", "暂停", "播放", "下一首"},
        {"ja", "スーパーノヴァ", "プレーヤー", "前へ", "一時停止", "再生", "次へ"},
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
