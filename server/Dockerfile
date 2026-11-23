# The scheduled server component (manuscript pp. 100-102). Configuration comes from the
# environment at run time (deploy/compose.yaml reads server/.env); nothing secret is baked in.
FROM node:24-alpine

ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# src/ runs the scheduler; scripts/ holds the participant erasure command
# (docs/dev/participant-erasure.md), run with `docker compose exec server node scripts/erase-account.js`,
# and the study extract (docs/dev/study-extract.md), `node scripts/study-extract.js`.
COPY src ./src
COPY scripts ./scripts

USER node
EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT:-8787}/health" > /dev/null || exit 1

CMD ["node", "src/index.js"]
