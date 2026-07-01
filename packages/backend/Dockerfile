FROM node:20-alpine AS builder

WORKDIR /app
COPY package.json package-lock.json* ./
COPY packages/backend/package.json ./packages/backend/
COPY packages/shared/package.json ./packages/shared/
COPY tsconfig.base.json ./

RUN npm ci --workspace=packages/backend --workspace=packages/shared

COPY packages/shared ./packages/shared
COPY packages/backend ./packages/backend

RUN npm run build -w packages/backend

# --- Production ---
FROM node:20-alpine

WORKDIR /app
COPY --from=builder /app/packages/backend/dist ./dist
COPY --from=builder /app/packages/backend/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY packages/backend/src/db/migrations ./src/db/migrations

ENV NODE_ENV=production
EXPOSE 3000

CMD ["node", "dist/server.js"]
