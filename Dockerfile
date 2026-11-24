# Production image for Coolify. Built in CI and pushed to GHCR; never built on the VPS.
# Runtime configuration (SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, ...) is injected by Coolify,
# so the same image is promoted from staging to production.

ARG NODE_VERSION=26
ARG PNPM_VERSION=12.20.0

FROM node:${NODE_VERSION}-alpine AS base
ARG PNPM_VERSION
# Node 25+ no longer ships corepack.
RUN npm install -g pnpm@${PNPM_VERSION}
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN pnpm build

FROM node:${NODE_VERSION}-alpine AS runner
WORKDIR /app
# HOSTNAME=:: listens on IPv4 and IPv6: on Alpine `localhost` resolves to ::1 first,
# and Coolify's healthcheck probes http://localhost inside the container.
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=:: \
    PORT=3000

RUN addgroup -S -g 1001 nodejs && adduser -S -u 1001 -G nodejs nextjs

# `pnpm build` (postbuild) already copied public/ and .next/static into the standalone folder.
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./

USER nextjs
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- "http://localhost:${PORT}/api/health" > /dev/null || exit 1

CMD ["node", "server.js"]
