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

# Настройки стенда живут в .env; в репозитории лежит только образец.
if [ ! -f .env ]; then
    cp .env.example .env
    echo "▸ создан .env из .env.example — поправьте, если нужны другие порты или пароли"
fi
if [ ! -f frontend/.env ]; then
    cp frontend/.env.example frontend/.env
fi
set -a
. ./.env
set +a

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
DONE
