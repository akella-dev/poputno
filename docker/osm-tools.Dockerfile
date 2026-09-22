# Утилиты подготовки данных OSM: склейка выгрузок и выборка объектов по тегам.
# Debian, а не Alpine: в Alpine пакета osmium-tool нет.
FROM debian:trixie-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends osmium-tool curl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /data
