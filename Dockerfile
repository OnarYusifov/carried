# --- deps ---
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# --- build ---
FROM node:22-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# --- run ---
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
# curl is required: the tracker.gg harvester falls back to it when Cloudflare
# blocks Node's native fetch.
RUN apk add --no-cache curl
COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/db ./db
COPY --from=builder /app/scripts ./scripts
COPY --from=builder /app/package.json ./package.json
# writable cache dir for shared match JSON
RUN mkdir -p /app/.cache/matches
EXPOSE 3000
# The existing carried-web application owns releases. Apply ordered migrations
# under a PostgreSQL advisory lock before replacing the web process, then hand
# PID 1 to Next so Dokploy stop/restart signals are preserved.
CMD ["sh", "-c", "node scripts/db-migrate.mjs && exec node server.js"]
