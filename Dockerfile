# Imagem de produção da Biblioteca Digital EEHC.
FROM node:22-bookworm-slim AS deps
WORKDIR /app/backend
# Ferramentas para compilar o better-sqlite3 caso não exista binário pronto para a arquitetura.
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev

FROM node:22-bookworm-slim
ENV NODE_ENV=production \
    BIBLIOTECA_DB_PATH=/data/biblioteca.db
WORKDIR /app/backend
COPY --from=deps /app/backend/node_modules ./node_modules
COPY backend/ ./
COPY ["novo front end/", "/app/novo front end/"]
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 3000
CMD ["node", "server.js"]
