# Эксплуатация стенда

Как устроен запуск, что делать при обновлении и куда смотреть, когда что-то
не так.

## Из чего состоит стенд

| Сервис | Что делает |
|---|---|
| `nginx` | единственная дверь наружу: `/api/v1` и `/healthz` → api, `/socket.io/` → realtime, `/media/` → файлы, остальное → frontend |
| `frontend` | Next.js: страницы, серверный рендер, ISR |
| `api` | PHP-FPM: REST, вся доменная логика |
| `worker` | потребитель RabbitMQ: подбор запросов к новым поездкам, письма |
| `scheduler` | раз в минуту: статусы поездок, истечение запросов, чистка журнала |
| `migrate` | разовый запуск при каждом `up`: применяет миграции |
| `realtime` | Socket.io: чат, живой трекинг, SOS, прогноз прибытия |
| `postgres`, `redis`, `rabbitmq` | данные, кэш и сессии, очереди |
| `valhalla` | граф дорог: маршруты и матрицы времени |
| `mailpit` | ловушка писем, веб-интерфейс на 8025 |

Порядок запуска соблюдается сам: api, worker и scheduler стартуют после того,
как база, кэш и брокер ответили на проверку готовности, а миграции
завершились. После перезагрузки машины или Docker всё поднимается снова
(`restart: unless-stopped`).

## Режимы

`APP_ENV` в `.env` выбирает и стадию сборки образов (`target` в
Dockerfile'ах), и файл режима — `COMPOSE_FILE` подключает
`docker-compose.yml` плюс `docker-compose.dev.yml` или
`docker-compose.prod.yml`.

| | `prod` | `dev` |
|---|---|---|
| Фронт | `next build`, `output: standalone`, `node server.js` | `next dev` с исходниками с диска |
| API | `composer install --no-dev`, `php.ini-production`, OPcache без проверки файлов | исходники с диска, OPcache перечитывает их через ~2 с |
| realtime | `node src/index.ts` | `node --watch src/index.ts` |
| Журналы контейнеров | ротация, 3 × 10 МБ | без ротации |
| Инструменты (phpunit, phpstan) | нет | есть |

```bash
# переключить режим
sed -i '' 's/^APP_ENV=.*/APP_ENV=dev/' .env   # или prod
docker compose up -d --build
```

Образы помечены режимом (`poputno-api:prod`, `poputno-api:dev`), поэтому
обратное переключение не пересобирает то, что уже собрано.

**В боевом режиме код живёт внутри образа.** После правок нужен
`docker compose up -d --build`, иначе сайт продолжит работать со старым.

## Повседневные команды

```bash
docker compose up -d --build                  # запустить или обновить
docker compose ps                             # состояние и проверки готовности
docker compose logs -f api worker             # хвост журналов
docker compose restart frontend               # перечитать новые маршруты Next в dev
docker compose down                           # остановить (данные в томах останутся)

docker compose exec api bin/console demo:seed --fresh   # пересоздать демо-данные
docker compose exec api bin/console demo:seed           # дозаполнить недостающее
docker compose exec api bin/console admin:grant <email> --role=admin
docker compose exec api php -d memory_limit=2G bin/console osm:import
docker compose exec api php -d memory_limit=2G bin/console osm:import --names   # только английские названия
```

Проверки кода — в режиме `dev`:

```bash
docker compose exec api vendor/bin/phpunit
docker compose exec api vendor/bin/phpstan analyse --memory-limit=1G
cd frontend && npx tsc --noEmit -p . && npx eslint src && yarn format:check
```

## Наблюдение

- **Снаружи**: `GET /healthz` проходит nginx → php-fpm → приложение. На нём
  стоит проверка готовности контейнера nginx.
- **Изнутри**: админка → «Обслуживание»: живы ли база, Redis, брокер, Valhalla
  и realtime, объём таблиц и журнала, давно ли отмечались worker и scheduler
  (молчание дольше трёх минут — повод чинить).
- **Журнал** — админка → «Журнал»: фильтры, сводка по уровням, цепочка одного
  запроса, выгрузка CSV. Уровень записи и срок хранения меняются там же, на
  лету.

## Резервная копия и восстановление

База:

```bash
docker compose exec -T postgres pg_dump -U poputno -Fc poputno > poputno.dump
# восстановить
docker compose exec -T postgres pg_restore -U poputno -d poputno --clean --if-exists < poputno.dump
```

Файлы (фото профиля и вложения переписки лежат в томе `poputno_media`):

```bash
docker run --rm -v poputno_media:/media -v "$PWD":/backup alpine \
    tar czf /backup/media.tgz -C /media .
```

Справочники OSM восстанавливать не нужно — они выводятся из выгрузок командой
`osm:import`. Граф Valhalla лежит в `data/valhalla` и пересобирается сам.

## Обновление

1. Забрать изменения.
2. `docker compose up -d --build` — пересобрать образы; миграции применятся
   сами при старте.
3. Проверить `docker compose ps` (все `healthy`) и открыть сайт.

Откат — вернуть код и повторить пункт 2; миграции Phinx умеют
`vendor/bin/phinx rollback`, но на стенде проще пересоздать демо-данные.

## Если что-то сломалось

| Симптом | Что смотреть |
|---|---|
| 502 на всём сайте | `docker compose ps`: жив ли `frontend`/`api`; `docker compose logs nginx` |
| 502 сразу после пересборки одного сервиса | nginx находит сервисы через DNS Docker на каждый запрос, но контейнер мог ещё не подняться — подождите проверку готовности |
| Поиск отвечает «маршрут не построить» | Valhalla: `curl http://127.0.0.1:8002/status`, `docker compose logs valhalla` |
| Письма не приходят | они и не должны уходить наружу: смотрите Mailpit на 8025; если пусто — `docker compose logs worker` |
| Уведомления не приходят мгновенно | `docker compose logs realtime`, проверьте, что браузер подключился к `/socket.io/` |
| «Слишком много попыток» при входе | сработал лимит неверных паролей; счётчик сам обнулится через `AUTH_LOGIN_WINDOW_MIN` минут |
| Админка просит код, а аутентификатора нет | `ADMIN_2FA_OPTIONAL=true` в `.env` включает кнопку «пропустить»; либо `bin/console admin:grant <email> --reset-2fa` |
| Кончилось место на диске | `docker system df`, чистка старых образов: `docker image prune` |

## Что останется после `down`

Данные лежат в именованных томах (`poputno_postgres`, `poputno_redis`,
`poputno_rabbitmq`, `poputno_media`) и переживают остановку и пересборку.
Полностью очистить стенд — `docker compose down -v` (удалит и базу, и
загруженные файлы).
