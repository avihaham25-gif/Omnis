FROM node:20-alpine AS builder

WORKDIR /app

# Copy workspace root files
COPY package.json package-lock.json* tsconfig.base.json ./
COPY packages/frontend/package.json ./packages/frontend/
COPY packages/shared/package.json ./packages/shared/

# Install ALL workspace deps
RUN npm ci

# Copy source
COPY packages/shared ./packages/shared
COPY packages/frontend ./packages/frontend

# Build-time env (baked into the JS bundle)
ARG VITE_API_URL=http://localhost:3000
ENV VITE_API_URL=$VITE_API_URL

# Build frontend (Vite → dist/)
RUN npm run build -w packages/frontend

# --- Production (Nginx) ---
FROM nginx:alpine

# Copy built static files
COPY --from=builder /app/packages/frontend/dist /usr/share/nginx/html

# SPA fallback + reverse proxy for API and baseline assumptions JSON
RUN printf 'server {\n  listen 80;\n  root /usr/share/nginx/html;\n  location /data/assumptions/ {\n    proxy_pass http://backend:3000;\n    proxy_http_version 1.1;\n    proxy_set_header Host $host;\n  }\n  location /api/ {\n    proxy_pass http://backend:3000;\n    proxy_http_version 1.1;\n    proxy_set_header Host $host;\n  }\n  location / {\n    try_files $uri $uri/ /index.html;\n  }\n}\n' > /etc/nginx/conf.d/default.conf

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
