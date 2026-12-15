ARG IMAGE
FROM ${IMAGE} AS transfer-patch
COPY upstream-project/backend/src/services/fileTransferService.js /patch-src/backend/src/services/
COPY upstream-project/backend/tests/services/native-rsync-transfer.test.js /patch-src/backend/tests/services/
COPY patches/cifs-copy.patch /tmp/cifs-copy.patch
RUN cmp /app/src/services/fileTransferService.js /patch-src/backend/src/services/fileTransferService.js \
    && apk add --no-cache patch=2.8.1-r0 \
    && patch --fuzz=0 -d /patch-src -p1 < /tmp/cifs-copy.patch

FROM ${IMAGE}
COPY --from=transfer-patch /patch-src/backend/src/services/fileTransferService.js /app/src/services/fileTransferService.js
# Upstream's Node predates the October 2026 security release.
COPY --from=node:24.22.1-alpine3.24 /usr/local/bin/node /usr/local/bin/node
ENV NODE_VERSION=24.22.1
