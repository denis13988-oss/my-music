#!/bin/sh
# Запуск сервера с чистыми данными и тестов: sh run.sh <бинарник>
pkill -x "$(basename "$1")" ; sleep 0.5
rm -rf "/tmp/lkt/Music/Любимая музыка"; rm -f /tmp/lkt/cfg/MusicServer/favs.json /tmp/lkt/cfg/MusicServer/favdirs.json /tmp/lkt/cfg/MusicServer/playlists.json /tmp/lkt/cfg/MusicServer/history.json /tmp/lkt/cfg/MusicServer/stats.json
python3 -c "
import wave,os
d='/tmp/lkt/extra/Epsilon/Far'; os.makedirs(d,exist_ok=True)
for i in range(1,6):
    w=wave.open(f'{d}/{i:02d} Far song {i}.wav','wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(8000); w.writeframes(b'\\0\\0'*8000*20); w.close()
"
(cd /tmp/lkt && XDG_CONFIG_HOME=/tmp/lkt/cfg HOME=/tmp/lkt nohup "$1" > /tmp/lkt/srv.log 2>&1 &)
sleep 2
cd "$(dirname "$0")"
timeout 150 node pc.js 2>&1 | grep "FAIL\|ВСЁ\|ПРОВАЛ"
timeout 100 node mob.js 2>&1 | grep "FAIL\|ВСЁ\|ПРОВАЛ"
