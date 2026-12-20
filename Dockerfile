# Lofi Solitaire: the `web` target builds the static site and serves it with
# nginx; the `server` target is the usage log endpoint behind it.

FROM node:24-alpine AS build
WORKDIR /app
# Manifests first so the dependency layer is cached across source changes.
COPY package.json package-lock.json ./
COPY core/package.json core/
COPY cli/package.json cli/
COPY web/package.json web/
COPY server/package.json server/
RUN npm ci
COPY core core
COPY web web
RUN npm run build:core && npm run build:web

FROM build AS build-server
COPY server server
RUN npm run build:server

# No node_modules: the server only uses what Node comes with.
FROM node:24-alpine AS server
WORKDIR /app
COPY server/package.json ./
COPY --from=build-server /app/server/dist dist
# A new named volume takes over this directory's owner, so `node` can write.
RUN mkdir /data && chown node:node /data
ENV HOST=0.0.0.0 PORT=8787 USAGE_LOG=/data/usage.jsonl
USER node
VOLUME /data
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8787/api/health || exit 1
CMD ["node", "dist/index.js"]

# Last, so it is what a plain `docker build .` makes.
# Floating stable tag so each rebuild picks up nginx and Alpine security fixes.
FROM nginx:stable-alpine AS web
COPY web/docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/web/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
