# Built from registry/: docker build -f docker/Dockerfile .
FROM node:24-slim
WORKDIR /relay
# workerd checks the certificates of who it talks to (DNS over https, other relays) and the slim image has none.
RUN apt-get update -qq && apt-get install -y -qq --no-install-recommends ca-certificates >/dev/null && rm -rf /var/lib/apt/lists/*
RUN npm init -y >/dev/null && npm pkg set type=module >/dev/null && npm install --omit=dev --no-audit --no-fund miniflare@5.20261217.1 && mkdir /data && chown node /data
COPY src ./src
COPY schema.sql docker/server.mjs ./
USER node
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --start-period=20s CMD node -e "fetch('http://127.0.0.1:8080/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "server.mjs"]
