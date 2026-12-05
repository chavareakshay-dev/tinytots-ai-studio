# syntax=docker/dockerfile:1

# TinyTots AI Studio — production image for the web app and render worker.
# SQLite lives on a mounted volume; apply migrations at container start.
FROM node:20-bookworm-slim AS builder

WORKDIR /app

# Prisma needs OpenSSL at generate/runtime. ca-certificates keeps HTTPS usable
# for any future provider connectors.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY apps/worker/package.json apps/worker/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/validation/package.json packages/validation/package.json
COPY packages/database/package.json packages/database/package.json
COPY packages/ai-core/package.json packages/ai-core/package.json
COPY packages/video-engine/package.json packages/video-engine/package.json

RUN npm ci

COPY . .

# Build-time configuration only. The real database URL is supplied at runtime;
# these values let Prisma generate and Next.js validate the environment.
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    DATABASE_URL="file:/tmp/build.db" \
    APP_URL="http://localhost:3000"

RUN npx prisma generate && npm run build

FROM node:20-bookworm-slim AS runner

WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates ffmpeg \
  && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    DATABASE_URL="file:/data/tinytots.db" \
    STORAGE_DIR="/data/storage"

# The application and its dependencies (including the Prisma CLI used by the
# startup migration) are copied as-is. This keeps the image simple and makes
# `prisma migrate deploy` available without a separate tooling image.
COPY --from=builder /app ./

RUN mkdir -p /data/storage && chown -R node:node /app /data

USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Apply committed migrations, then start Next.js. Never run `migrate reset`
# here: it would destroy user data.
CMD ["sh", "-c", "npx prisma migrate deploy && npm run start"]
