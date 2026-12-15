FROM node:24-slim
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --omit=dev
COPY src ./src
COPY public ./public
COPY assets ./assets
ENV NODE_ENV=production
# App data (SQLite db + downloaded song MP3s) lives in /app/data.
# On Render/Fly, mount a persistent disk at this path or data is lost on redeploy.
ENV DATA_DIR=/app/data
EXPOSE 3000
CMD ["node", "src/server.js"]
