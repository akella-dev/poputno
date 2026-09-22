# Образ api: php-fpm для HTTP; тот же образ крутит worker, scheduler и
# миграции (bin/console, phinx), поэтому доменный код у них общий.
#
# Стадии выбирает APP_ENV (target в docker-compose.yml):
#   dev  — с инструментами проверки (phpunit, phpstan); исходники приходят
#          с диска, OPcache перечитывает изменённые файлы;
#   prod — без инструментов, код внутри образа, OPcache файлы не проверяет.
FROM php:8.5-fpm-alpine AS base

# intl: MessageFormatter — переводы в синтаксисе ICU, как у next-intl на фронте.
# gd (+jpeg/webp) и exif: фото профиля перекодируются в WebP с учётом поворота.
RUN apk add --no-cache postgresql-libs icu-libs libpng libjpeg-turbo libwebp \
    && apk add --no-cache --virtual .build-deps postgresql-dev icu-dev libpng-dev libjpeg-turbo-dev libwebp-dev linux-headers $PHPIZE_DEPS \
    && docker-php-ext-configure gd --with-jpeg --with-webp \
    && docker-php-ext-install pdo_pgsql pcntl sockets bcmath intl gd exif \
    && apk del .build-deps

# Загрузка: вложение в переписке до 10 МБ (с запасом на заголовки multipart).
RUN printf "upload_max_filesize=11M\npost_max_size=12M\n" > /usr/local/etc/php/conf.d/uploads.ini

# Пять процессов по умолчанию — мало: поиск ждёт Valhalla секундами, и
# одна страница с несколькими запросами занимала бы все.
RUN printf "[www]\npm.max_children = 16\npm.start_servers = 4\npm.min_spare_servers = 2\npm.max_spare_servers = 8\n" \
    > /usr/local/etc/php-fpm.d/zz-pool.conf

# Каталог загрузок — именованный том media: Docker при первом подключении
# копирует в него этот каталог вместе с владельцем (php-fpm пишет как www-data).
RUN mkdir -p /var/www/media/avatars /var/www/media/chat && chown -R www-data:www-data /var/www/media

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

WORKDIR /var/www/api

FROM base AS dev

COPY composer.json composer.lock ./
RUN composer install --no-interaction --no-scripts --no-autoloader --prefer-dist

COPY . .
RUN composer dump-autoload --optimize

CMD ["php-fpm"]

FROM base AS prod

# Боевой php.ini: ошибки — в журнал, а не в ответ; версию PHP в заголовках
# не называем (в php.ini-production она всё ещё включена). Код в образе не
# меняется, поэтому OPcache не тратит время на проверку файлов.
RUN cp "$PHP_INI_DIR/php.ini-production" "$PHP_INI_DIR/php.ini" \
    && printf "expose_php=Off\nopcache.validate_timestamps=0\nopcache.memory_consumption=128\nopcache.max_accelerated_files=20000\n" \
    > "$PHP_INI_DIR/conf.d/prod.ini"

COPY composer.json composer.lock ./
RUN composer install --no-interaction --no-scripts --no-autoloader --prefer-dist --no-dev

COPY . .
RUN composer dump-autoload --optimize --no-dev

CMD ["php-fpm"]
