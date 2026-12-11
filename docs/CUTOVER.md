# Переезд с Flutter на веб

## 1. Один раз: разрешить вход через Google на своём домене

Веб-приложение входит через `https://simplebudget-family.web.app/__/auth/handler`
(так вход работает и в приложении на экране «Домой» на iPhone).

Google Cloud Console → проект `simplebudget-family` → APIs & Services → Credentials →
OAuth 2.0 Client IDs → **Web client (auto created by Google Service)** →
Authorized redirect URIs → добавить:

- `https://simplebudget-family.web.app/__/auth/handler`
- `https://simplebudget-family.firebaseapp.com/__/auth/handler` (если ещё нет)

Сохранить. Применяется за несколько минут.

## 2. Выкладка

```bash
cd web
npm run deploy      # тесты → сборка → hosting + правила + индексы + функции
```

Адрес: https://simplebudget-family.web.app. На iPhone: Safari → «Поделиться» →
«На экран „Домой“».

## 3. Пробный период

Пользуйтесь вебом параллельно. Данные в вебе — снимок на момент последнего
`migrate --apply`; что внесено во Flutter после него, в вебе не видно, и наоборот.

## 4. День переезда

1. Вы с Анной перестаёте вносить траты во Flutter.
2. Подтянуть всё новое из Flutter (записи, сделанные в вебе, не трогаются):
   ```bash
   cd web
   npm run migrate -- --household 5S9LSdvltKu5qfWLoMaN            # сверка
   npm run migrate -- --household 5S9LSdvltKu5qfWLoMaN --apply    # запись
   ```
   Повторный перенос не трогает то, что уже есть в v2 (правки, сделанные в вебе),
   и только добавляет новое из Flutter. `--overwrite` — переписать всё из v1.
3. Заморозить v1: `v1Writable()` уже `false` в репозитории — выкладывается вместе с
   `npm run deploy`. Flutter-приложение остаётся только для чтения;
   заодно закрывается общий доступ к `loanPayments` между семьями.
4. Через 1–2 недели, если всё в порядке, старые коллекции можно удалить
   (бэкап: `gs://simplebudget-family-backup/2026-12-11`).
