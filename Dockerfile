# cache-bust 2026-12-12-1511
FROM node:20-alpine

RUN apk add --no-cache ffmpeg

WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev || true

COPY src ./src
COPY web ./web

ENV PORT=8000
EXPOSE 8000

CMD ["node", "src/server.js"]