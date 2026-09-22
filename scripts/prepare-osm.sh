#!/usr/bin/env bash
# Подготовка данных OpenStreetMap для «Попутно».
#
# 1. Качает выгрузки Geofabrik по ЦФО и СЗФО.
# 2. Склеивает их в один файл — граф Valhalla собирается из него
#    (сборка из нескольких pbf не рекомендуется: valhalla#3925).
# 3. Вырезает то, что нужно нашей базе:
#    - населённые пункты (автодополнение, узлы пересадок);
#    - точки, где машине можно законно остановиться (умная точка посадки);
#    - границы регионов (подпись «Никольское, Тверская обл.»).
#
# Идемпотентен: повторный запуск докачивает только обновлённые выгрузки.
# Запуск: ./scripts/prepare-osm.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OSM="$ROOT/data/osm"
VALHALLA="$ROOT/data/valhalla"
IMAGE=poputno-osm-tools

REGIONS=(central-fed-district northwestern-fed-district)

mkdir -p "$OSM" "$VALHALLA"

docker build -q -t "$IMAGE" -f "$ROOT/docker/osm-tools.Dockerfile" "$ROOT/docker" >/dev/null

run() {
    docker run --rm -v "$OSM:/data" -v "$VALHALLA:/valhalla" "$IMAGE" "$@"
}

for region in "${REGIONS[@]}"; do
    echo "→ скачиваю $region"
    # -z: качать, только если на сервере файл новее локального.
    run curl -sSfL -z "$region.osm.pbf" -o "$region.osm.pbf" \
        "https://download.geofabrik.de/russia/$region-latest.osm.pbf"
done

echo "→ склеиваю выгрузки"
run osmium merge "${REGIONS[@]/%/.osm.pbf}" -o region.osm.pbf --overwrite

echo "→ населённые пункты"
run osmium tags-filter region.osm.pbf n/place=city,town,village,hamlet \
    -o places.osm.pbf --overwrite
run osmium export places.osm.pbf -f geojsonseq -o places.geojsonseq \
    --attributes=type,id --overwrite

echo "→ точки остановки (АЗС, остановки, парковки, площадки отдыха)"
run osmium tags-filter region.osm.pbf \
    nwr/amenity=fuel n/highway=bus_stop nwr/amenity=parking nwr/highway=services,rest_area \
    -o stops.osm.pbf --overwrite
run osmium export stops.osm.pbf -f geojsonseq -o stops.geojsonseq \
    --attributes=type,id --overwrite

echo "→ границы регионов"
run osmium tags-filter region.osm.pbf r/admin_level=4 -o regions.osm.pbf --overwrite
run osmium export regions.osm.pbf -f geojsonseq -o regions.geojsonseq \
    --geometry-types=polygon --overwrite

# Valhalla берёт все *.pbf из своего каталога — кладём туда только склейку.
if ! cmp -s "$OSM/region.osm.pbf" "$VALHALLA/region.osm.pbf"; then
    cp "$OSM/region.osm.pbf" "$VALHALLA/region.osm.pbf"
fi

echo "✓ готово: $(ls -1 "$OSM"/*.geojsonseq | wc -l | tr -d ' ') файла выборок в data/osm"
