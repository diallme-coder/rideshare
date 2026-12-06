# ConakryGo API (also serves the web apps in ../web)
FROM node:22-alpine AS base
WORKDIR /app
ENV NODE_ENV=production

COPY backend/package.json backend/package-lock.json* ./backend/
RUN cd backend && (npm ci --omit=dev || npm install --omit=dev) && npm cache clean --force

COPY backend ./backend
COPY database ./database
COPY web ./web

USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:8080/health || exit 1
WORKDIR /app/backend
CMD ["node", "src/server.js"]
