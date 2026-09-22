# Разработка

Как устроен репозиторий, по каким правилам в нём пишут и что нужно сделать,
чтобы добавить типовую вещь.

## Раскладка

```
api/          REST API, доменная логика, воркер и планировщик (bin/console)
  src/Action/*    тонкие HTTP-действия: разбор ввода → вызов домена → JSON
  src/Domain/*    вся логика: Matching, Transfers, Pricing, Weather, Demand,
                  Trips, Bookings, Chat, Live, Admin…
  src/Http/*      middleware и контракт ошибок
  src/I18n/*      переводы API
  src/Infrastructure/*  база, Redis, RabbitMQ, почта, картинки, лимиты, логи
  migrations/     Phinx, SQL внутри
  lang/           тексты API (ICU)
  tests/Unit/     тесты алгоритмов
frontend/     Next.js: app/, components/, lib/, i18n/, messages/
realtime/     Socket.io-шлюз (TypeScript без сборки)
docker/       Dockerfile'ы и конфиг nginx
scripts/      setup.sh, prepare-osm.sh
docs/         эта документация
```

Действие ничего не решает само: оно разбирает ввод (`Http\Input`), зовёт
доменный сервис и отдаёт JSON. Логика живёт в `Domain` и не знает про HTTP —
поэтому её можно звать из консольных команд и покрывать тестами без сети.

## Правила

- **Язык.** Комментарии и документация — по-русски, с «ё». Идентификаторы — по-английски.
  Комментарий объясняет «почему», а не пересказывает код.
- **Тексты интерфейса** — только в `frontend/messages/{ru,en}.json`, ключ
  заводится сразу в обоих файлах (точки в имени ключа запрещены). Тексты API —
  `api/lang/{ru,en}.php`, в коде — `Message` с параметрами.
- **Настройки** — только в `.env`: `settings.php` и `config.ts` читают
  окружение **без значений по умолчанию**. Новая настройка — строка в
  `.env.example` плюс описание в
  [справочнике настроек](../reference/configuration.md), а не константа в коде.
- **Фронт** — только семантические токены дизайн-системы, без hex; новые
  токены задаются сразу в обеих темах. Ссылки и переходы — через обёртки
  `@/i18n/navigation`.
- **Цена и крюк считаются только на сервере**; клиентским числам не доверяем.
- **Приоритет не продаётся**: порядок выдачи не зависит от денег
  ([почему](../features/pricing.md#почему-приоритет-не-продаётся)).
- **Админка не исполняет команд**: новая возможность — отдельное действие с
  понятными границами и записью в аудит.

## Как добавить…

### …эндпоинт

1. Действие в `api/src/Action/<Раздел>/…Action.php`: разбор ввода через
   `Input::body()`/`Input::query()`, вызов домена, `Json::respond()`.
2. Маршрут в `api/config/routes.php` — в нужную группу (публичная,
   `RequireAuth`, `RequireStaff`).
3. Логика — в `Domain`, зависимости приходят через конструктор (PHP-DI
   собирает их сам).
4. Тексты ошибок — ключами в `api/lang/*.php`.
5. Строку в [справочник API](../reference/api.md).

### …страницу

1. Папка в `frontend/src/app/[locale]/…` с `page.tsx`.
2. Данные для первого экрана — на сервере (`lib/server/api.ts`), в кэш клиента
   через `Prefetched`.
3. Метаданные — `seo()`/`pageMetadata`; личные страницы закрываются
   `index: false`.
4. Тексты — в `messages/{ru,en}.json`.
5. Если страница закрытая — добавить её в список в `src/proxy.ts`.

> В dev новая папка маршрута при запущенном сервере не видна (404) —
> `docker compose restart frontend`.

### …поле в базе

1. Миграция: `docker compose exec api vendor/bin/phinx create AddSomething`,
   SQL внутри `up()`/`down()`.
2. Применить: `docker compose up -d migrate` (или перезапуск стенда).
3. Отразить в [модели данных](../reference/data-model.md).

### …настройку, которую меняют на лету

Ключ в `Domain/Admin/Settings::SCHEMA` (тип, границы, значение по умолчанию) —
и он появится в админке. В базу попадает только то, что описано в схеме.

### …событие между сервисами

- Мгновенное в браузер: `Realtime::emit(['user:…'], 'event', [...])`.
- Долгое: `EventBus::publish('type', [...])` плюс очередь и привязка в
  `Infrastructure/Topology` и обработчик в `WorkerCommand`.

## Проверки

Режим `APP_ENV=dev` (в боевом образе инструментов нет):

```bash
docker compose exec api vendor/bin/phpunit
docker compose exec api vendor/bin/phpstan analyse --memory-limit=1G
cd frontend && npx tsc --noEmit -p . && npx eslint src && yarn format:check
```

PHPStan — уровень 6. Тесты — алгоритмы, которые можно проверить без базы и
сети: вставка пассажира, окна крюка, CSA, честная цена, полилинии, правила
погоды, формула `fit`, TOTP, переводы, адрес клиента, лимиты.

## Грабли

- **PHP-FPM** перечитывает файлы через ~2 секунды (OPcache); в боевом режиме —
  не перечитывает вовсе, нужна пересборка.
- **Типы `PageProps<"/[locale]/path">`** появляются после `npx next typegen`.
- **Английские названия мест** доливаются без переимпорта:
  `bin/console osm:import --names`.
- **`TRUNCATE users CASCADE`** (в `demo:seed --fresh`) задевает `logs`,
  `audit_log` и `app_settings` — настройки сидер возвращает к значениям по
  умолчанию сам.
- **В zsh** `echo` портит `\` в JSON — для проверок API берите Python или PHP;
  переменная `path` в zsh — это `PATH`.
- **Стили MapLibre** подключаются позже `globals.css`, поэтому переопределять
  их нужно селектором с `.maplibregl-map …`.
- **Страницы «список + карта»** требуют сетки с
  `lg:h-[calc(100dvh-3.5rem)] lg:min-h-0 lg:flex-none lg:grid-rows-[minmax(0,1fr)]`,
  иначе длинная колонка растягивает карту.
- **На `docker build` API недоступен**: страница с данными, которую `next
  build` соберёт заранее, запечётся пустой. Такие страницы рендерятся на запрос
  (`await connection()`), а ответ API кэшируется опцией `revalidate`.
