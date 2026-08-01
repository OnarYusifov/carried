FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production

COPY career-backfill/package.json career-backfill/package-lock.json ./
RUN npm ci --omit=dev

COPY scripts/backfill-career-redis-to-postgres.mjs ./scripts/backfill-career-redis-to-postgres.mjs

USER node
CMD ["node", "scripts/backfill-career-redis-to-postgres.mjs"]
