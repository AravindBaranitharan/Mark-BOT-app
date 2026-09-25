FROM node:20-alpine AS base

# ── deps: install all dependencies ──────────────────────────────────────────
FROM base AS deps
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app
COPY package.json package-lock.json* ./
COPY prisma ./prisma/
# Cache mount keeps the npm download cache between builds, so unchanged deps aren't re-downloaded
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

# ── builder: compile the Next.js app ────────────────────────────────────────
FROM base AS builder
RUN apk add --no-cache openssl
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production
# Node defaults to a ~1GB heap, which next build exceeds (OOM during type-check/page collection)
ENV NODE_OPTIONS=--max-old-space-size=3072
# prebuild generates prisma client; no DATABASE_URL = skips migrations (correct)
RUN npm run build

# ── migrator: runs prisma migrate deploy at deploy time ─────────────────────
# Only the Prisma CLI (pinned to the lockfile version) plus the schema and migrations.
# It no longer depends on the app build or the full node_modules tree.
FROM base AS migrator
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app
COPY package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm install --no-save --no-package-lock --no-audit --no-fund \
      prisma@$(node -p "require('./package-lock.json').packages['node_modules/prisma'].version") \
    && npx prisma --version
COPY prisma ./prisma
ENV NODE_ENV=production
CMD ["npx", "prisma", "migrate", "deploy"]

# ── runner: production app ───────────────────────────────────────────────────
FROM base AS runner
RUN apk add --no-cache openssl
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 nextjs
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
USER nextjs
EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"
CMD ["node", "server.js"]
