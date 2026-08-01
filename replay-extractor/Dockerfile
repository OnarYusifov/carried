# syntax=docker/dockerfile:1.7

ARG PARSER_REPOSITORY=https://github.com/michel-giehl/ValorantReplayParser.git
ARG PARSER_COMMIT=7106d5acba980c5bdc94a193918f605e43b3c687

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS parser-build
ARG PARSER_REPOSITORY
ARG PARSER_COMMIT

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates git \
    && rm -rf /var/lib/apt/lists/*

RUN git clone --filter=blob:none "${PARSER_REPOSITORY}" /src/ValorantReplayParser \
    && git -C /src/ValorantReplayParser checkout --detach "${PARSER_COMMIT}" \
    && test "$(git -C /src/ValorantReplayParser rev-parse HEAD)" = "${PARSER_COMMIT}"

COPY parser-patches/replay-metadata.patch /tmp/replay-metadata.patch
RUN git -C /src/ValorantReplayParser apply --check /tmp/replay-metadata.patch \
    && git -C /src/ValorantReplayParser apply /tmp/replay-metadata.patch

RUN dotnet publish /src/ValorantReplayParser/src/CliReader/CliReader.csproj \
    --configuration Release \
    --runtime linux-x64 \
    --self-contained true \
    -p:PublishSingleFile=true \
    --output /out/parser

FROM node:22-bookworm-slim AS runtime

WORKDIR /app

ENV NODE_ENV=production \
    DATA_DIR=/data \
    PARSER_BIN=/opt/valorant-parser/CliReader \
    MAX_UPLOAD_BYTES=1610612736 \
    PARSE_TIMEOUT_MS=900000 \
    REPLAY_WORKER_CONCURRENCY=1

RUN apt-get update \
    && apt-get install -y --no-install-recommends libicu72 libssl3 \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --create-home --uid 10001 extractor \
    && mkdir -p /data/jobs /opt/valorant-parser \
    && chown -R extractor:extractor /data /app

COPY --from=parser-build /out/parser/ /opt/valorant-parser/
COPY --chown=extractor:extractor package.json package-lock.json /app/
RUN npm ci --omit=dev
COPY --chown=extractor:extractor intake-worker.mjs /app/intake-worker.mjs
COPY --chown=extractor:extractor agent-catalog.mjs agent-catalog.json /app/

USER extractor

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD ["node", "-e", "const{statSync}=require('node:fs');const age=Date.now()-statSync('/tmp/carried-replay-worker-health').mtimeMs;if(age>90000)process.exit(1)"]

CMD ["node", "/app/intake-worker.mjs"]
