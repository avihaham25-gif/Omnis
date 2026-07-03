FROM node:20-alpine

WORKDIR /app

# Copy workspace root files
COPY package.json package-lock.json* tsconfig.base.json ./
COPY packages/backend/package.json ./packages/backend/
COPY packages/shared/package.json ./packages/shared/

# Install ALL workspace deps (including tsx for runtime)
RUN npm ci

# Copy source (tsx runs TypeScript directly — no build step needed)
COPY packages/shared ./packages/shared
COPY packages/backend ./packages/backend

ENV NODE_ENV=production
EXPOSE 3000

# Create startup script that runs migrations then starts the server
RUN printf '#!/bin/sh\nnpx tsx packages/backend/src/db/migrate.ts\nnpx tsx packages/backend/src/index.ts\n' > /app/start.sh && chmod +x /app/start.sh

CMD ["/bin/sh", "/app/start.sh"]
