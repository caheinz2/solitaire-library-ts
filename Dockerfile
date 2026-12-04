# Lofi Solitaire web front end: build the static site, then serve it with nginx.

FROM node:22-alpine AS build
WORKDIR /app
# Manifests first so the dependency layer is cached across source changes.
COPY package.json package-lock.json ./
COPY core/package.json core/
COPY cli/package.json cli/
COPY web/package.json web/
RUN npm ci
COPY core core
COPY web web
RUN npm run build:core && npm run build:web

FROM nginx:1.29-alpine
COPY web/docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/web/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
