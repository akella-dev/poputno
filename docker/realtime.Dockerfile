# Realtime-шлюз: Node 24 запускает TypeScript напрямую (type stripping), без
# сборки. Стадии выбирает APP_ENV (target в docker-compose.yml): dev
# перезапускается при правке файлов, prod — просто работает.
FROM node:24-alpine AS base

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY . .

EXPOSE 3001

FROM base AS dev

CMD ["node", "--watch", "src/index.ts"]

FROM base AS prod

ENV NODE_ENV=production
USER node
CMD ["node", "src/index.ts"]
