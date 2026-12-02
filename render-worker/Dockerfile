# GifSpark render worker (Cloud Run). Node 22 + Debian ffmpeg, no npm dependencies.
FROM node:22-bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY tracks.json server.mjs cli.mjs ./
COPY lib ./lib
COPY audio ./audio

ENV NODE_ENV=production PORT=8080
USER node
EXPOSE 8080
CMD ["node", "server.mjs"]
