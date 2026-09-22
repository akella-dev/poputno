#!/usr/bin/env bash
# «Попутно» с нуля одной командой: данные OSM → сборка и запуск (схема базы
# применяется при запуске сама) → справочники → граф дорог → демо-данные.
# Повторный запуск безопасен (кроме демо-данных: они пересоздаются с флагом
# --fresh). Режим сборки — APP_ENV из .env (по образцу — боевой, prod).
#
# Запуск: ./scripts/setup.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# Проверяем окружение до первого долгого шага: на чужой машине может не
# оказаться Docker или он окажется старым (нужен Compose v2, «docker compose»).
if ! command -v docker >/dev/null 2>&1; then
    echo "Нужен Docker: https://docs.docker.com/get-docker/" >&2
    exit 1
fi
if ! docker compose version >/dev/null 2>&1; then
    echo "Нужен Docker с Compose v2 (команда «docker compose», а не «docker-compose»)." >&2
    exit 1
fi
if ! docker info >/dev/null 2>&1; then
    echo "Docker установлен, но не запущен — запустите Docker Desktop или демон." >&2
    exit 1
fi

# Настройки стенда живут в .env; в репозитории лежит только образец.
if [ ! -f .env ]; then
    cp .env.example .env
    echo "▸ создан .env из .env.example — поправьте, если нужны другие порты или пароли"
fi
if [ ! -f frontend/.env ]; then
    cp frontend/.env.example frontend/.env
fi
# COMPOSE_FILE из .env разворачивается здесь же: дальше все вызовы
# docker compose получают его готовым, без разбора переменных внутри файла.
set -a
. ./.env
set +a

if [ ! -f "docker-compose.${APP_ENV}.yml" ]; then
    echo "Нет файла режима docker-compose.${APP_ENV}.yml — проверьте APP_ENV в .env (prod или dev)." >&2
    exit 1
fi

echo "▸ 1/5 Данные OpenStreetMap (ЦФО + СЗФО, ~1.5 ГБ, скачиваются один раз)"
./scripts/prepare-osm.sh

# up дожидается сервиса migrate: к концу шага схема базы уже на месте.
echo "▸ 2/5 Сборка и запуск сервисов (режим ${APP_ENV}), схема базы"
docker compose up -d --build

echo "▸ 3/5 Справочники: регионы, населённые пункты, точки остановки"
docker compose exec -T api php -d memory_limit=2G bin/console osm:import

echo "▸ 4/5 Граф дорог Valhalla (первая сборка — несколько минут)"
until curl -sf -o /dev/null "http://127.0.0.1:${VALHALLA_LOCAL_PORT}/status"; do
    printf '.'
    sleep 10
done
echo

echo "▸ 5/5 Демо-данные"
docker compose exec -T api php -d memory_limit=1G bin/console demo:seed --fresh

cat <<DONE

✓ Готово (режим ${APP_ENV})
  Сайт:       ${APP_URL}
  Вход:       driver@ / passenger@ / support@ / admin@poputno.local, пароль demo12345
  Письма:     http://localhost:${MAILPIT_PORT}
  RabbitMQ:   http://localhost:${RABBITMQ_UI_PORT} (${RABBITMQ_USER} / ${RABBITMQ_PASSWORD})

  Демо-поездки отсчитываются от сегодняшнего дня. Если стенд простоит больше
  суток, перед показом освежите их:
  docker compose exec api php -d memory_limit=1G bin/console demo:seed --fresh
DONE
