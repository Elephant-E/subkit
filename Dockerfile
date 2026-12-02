FROM node:22.18-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY . .

RUN addgroup -S subkit && adduser -S subkit -G subkit && mkdir -p /data && chown -R subkit:subkit /app /data
USER subkit

ENV PORT=8787 DATA_DIR=/data
VOLUME ["/data"]
EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" >/dev/null || exit 1

CMD ["node", "src/dev-server.ts"]
