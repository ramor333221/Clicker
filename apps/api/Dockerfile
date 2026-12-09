# syntax=docker/dockerfile:1.7
# Build context: repository root.
# Optional build secret "extra_ca": extra root certificates for networks that inspect HTTPS.
# It is used only while building and is never stored in an image layer.
FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
RUN corepack enable && corepack prepare pnpm@9.15.4 --activate
WORKDIR /repo

FROM base AS build
COPY . .
RUN --mount=type=secret,id=extra_ca,required=false \
  if [ -s /run/secrets/extra_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/extra_ca; fi; \
  pnpm install --frozen-lockfile \
  && pnpm turbo run build --filter=@klikerim/api... \
  && pnpm deploy --filter=@klikerim/api --prod /out \
  && cp -r apps/api/dist /out/dist \
  && cd /out && node node_modules/prisma/build/index.js generate

FROM node:22-bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates tini \
  && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out ./
USER node
EXPOSE 3001
# Apply pending migrations, then start. tini forwards SIGTERM for graceful shutdown.
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["sh", "-c", "node node_modules/prisma/build/index.js migrate deploy && exec node dist/main.js"]
