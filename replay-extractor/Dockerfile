FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production \
    REPLAY_MAX_UPLOAD_BYTES=1610612736 \
    REPLAY_WORKER_CONCURRENCY=2 \
    REPLAY_WORKER_HEALTH_FILE=/tmp/replay-intake-worker-health

RUN addgroup -g 10001 intake \
    && adduser -D -u 10001 -G intake intake

COPY --chown=intake:intake package.json package-lock.json /app/
RUN npm ci --omit=dev
COPY --chown=intake:intake intake-worker.mjs replay-routing.mjs /app/

USER intake

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD ["node", "-e", "const{statSync}=require('node:fs');const age=Date.now()-statSync('/tmp/replay-intake-worker-health').mtimeMs;if(age>90000)process.exit(1)"]

CMD ["node", "/app/intake-worker.mjs"]
