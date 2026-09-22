# Образ фронта. Стадии выбирает APP_ENV (target в docker-compose.yml):
#   dev  — next dev: исходники приходят с диска, страница обновляется сама;
#   prod — next build в самодостаточный сервер (output: "standalone"):
#          без исходников и node_modules целиком, только то, что нужно в работе.
FROM node:24-alpine AS deps

WORKDIR /app

COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile

FROM deps AS dev

COPY . .

EXPOSE 3000
CMD ["yarn", "dev", "--hostname", "0.0.0.0"]

FROM deps AS build

COPY . .

# API на сборке недоступен, поэтому страницы с данными (главная, карта
# спроса, sitemap) не собираются заранее, а рендерятся на запрос с кэшем
# ответов API. Адрес сайта нужен тем, что всё же собираются заранее.
ARG SITE_URL
ENV SITE_URL=$SITE_URL \
    NEXT_TELEMETRY_DISABLED=1
RUN yarn build

FROM node:24-alpine AS prod

WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000

# Владелец — node: сервер пишет кэш страниц (ISR) в .next/cache.
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
# Шрифт картинок-превью читается с диска (lib/og.tsx) — кладём явно, не
# полагаясь на то, что трассировка сборки его заметит.
COPY --from=build --chown=node:node /app/src/app/fonts ./src/app/fonts

USER node
EXPOSE 3000
CMD ["node", "server.js"]
