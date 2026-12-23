FROM node:24-slim
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --omit=dev
COPY src ./src
COPY public ./public
# The three media files were uploaded to the repo root, two under their
# download names (which contain spaces/punctuation the Docker COPY parser
# chokes on). Stage the repo and pick them out with shell globs instead.
# The small header logo + favicon live in assets-src/ as base64 text (the
# snapshot push tool is UTF-8-only) and are decoded into assets/ below.
COPY . ./__stage
RUN mkdir -p assets \
  && cp __stage/ad.mp4 assets/ad.mp4 \
  && cp __stage/*bonnie*.mp3 assets/bonnie.mp3 \
  && cp __stage/*logo*.png assets/logo.png \
  && base64 -d __stage/assets-src/logo-small.png.b64 > assets/logo-small.png \
  && base64 -d __stage/assets-src/favicon.png.b64 > assets/favicon.png \
  && base64 -d __stage/assets-src/cat-wait.mp4.b64 > assets/cat-wait.mp4 \
  && rm -rf __stage
ENV NODE_ENV=production
# App data (SQLite db + downloaded song MP3s) lives in /app/data.
# On Render/Fly, mount a persistent disk at this path or data is lost on redeploy.
ENV DATA_DIR=/app/data
EXPOSE 3000
CMD ["node", "src/server.js"]
