FROM node:22-slim
RUN apt-get update && apt-get install -y --no-install-recommends poppler-utils sqlite3 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --chown=root:root . .
# the app writes only to /data (database, uploads, backups); it runs as the unprivileged "node" user
RUN mkdir -p /data && chown node:node /data
ENV NODE_ENV=production DATA_DIR=/data PORT=3000 TZ=UTC
VOLUME /data
EXPOSE 3000
USER node
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD node -e "fetch('http://localhost:3000/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","--no-warnings","server.js"]
