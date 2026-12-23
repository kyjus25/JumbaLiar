FROM oven/bun:1-alpine AS builder
WORKDIR /app

COPY package.json bun.lock* ./
RUN bun install --frozen-lockfile || bun install

COPY . .
RUN bun run build

FROM oven/bun:1-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000
ENV JUMBALIAR_DATA_DIR=/data

COPY --from=builder /app/.output ./.output
COPY --from=builder /app/package.json ./package.json

RUN mkdir -p /data/uploads
VOLUME ["/data"]
EXPOSE 3000

CMD ["bun", ".output/server/index.mjs"]
