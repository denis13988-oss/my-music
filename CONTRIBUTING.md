# Участие в разработке · Contributing

🇷🇺 Спасибо, что хотите помочь «Моей музыке»! 🇬🇧 English below.

## 🇷🇺 Как помочь

- **Нашли баг?** Откройте [issue](../../issues/new/choose) по шаблону «Ошибка»: версия, Windows или Android, шаги и что ожидали увидеть. Скриншот или лог очень помогают.
- **Есть идея?** Шаблон «Идея». Сначала опишите, зачем это нужно, потом как это может выглядеть.
- **Хотите прислать код?** Сделайте форк, ветку от `main` и pull request. Один PR = одна задача.

### Перед pull request

1. Соберите и проверьте: `cd pc && go vet ./... && go test ./...` (инструкция по сборке в [README](README.md)).
2. Интерфейс один на ПК и телефон: `pc/web/index.html`. Модули «Музыкального уголка» лежат рядом (`room*.js/css`) и подключаются через `pc/room_*.go`.
3. Исходный язык интерфейса русский. Новые строки добавляйте в словари блока `<script id="i18n">` в `index.html` (12 языков), иначе они останутся по‑русски.
4. Без сторонних картинок, музыки и шрифтов с неясной лицензией. Всё нарисованное в уголке сделано вручную (SVG/CSS/Canvas), см. [docs/ROOM-ASSETS.txt](docs/ROOM-ASSETS.txt).
5. Никаких ключей, паролей и личных путей в коммитах. Подпись APK задаётся только переменными окружения.

Присылая код, вы соглашаетесь, что он распространяется под [GPL v3](LICENSE).

## 🇬🇧 How to help

- **Found a bug?** Open an [issue](../../issues/new/choose) with the «Bug» template: version, Windows or Android, steps, expected result. Screenshots or logs help a lot.
- **Have an idea?** Use the «Idea» template: explain the problem first, then the solution.
- **Sending code?** Fork, branch off `main`, open a pull request. One PR per change.

Before a PR: run `cd pc && go vet ./... && go test ./...`; the UI is shared by PC and phone (`pc/web/index.html`); Russian is the source UI language, add new strings to the `<script id="i18n">` dictionaries; no third‑party assets with unclear licenses; never commit keys or passwords (APK signing uses env vars only).

By contributing you agree that your code is released under the [GPL v3](LICENSE).
