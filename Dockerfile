FROM node:24-slim
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --omit=dev
COPY src ./src
COPY public ./public
# The three media files were uploaded to the repo root (two under their
# download names); assemble them into ./assets with the names the app serves.
COPY ["ad.mp4", "./assets/ad.mp4"]
COPY ["Bonnie's Galaxy — save as bonnie.mp3", "./assets/bonnie.mp3"]
COPY ["The logo — save as logo.png", "./assets/logo.png"]
ENV NODE_ENV=production
# App data (SQLite db + downloaded song MP3s) lives in /app/data.
# On Render/Fly, mount a persistent disk at this path or data is lost on redeploy.
ENV DATA_DIR=/app/data
EXPOSE 3000
CMD ["node", "src/server.js"]
