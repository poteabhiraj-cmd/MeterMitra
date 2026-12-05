# Multi-stage Dockerfile for MeterMitra (Node 20 + Express + Vite SPA)
FROM node:20-alpine AS builder
WORKDIR /app

ARG VITE_MAPS_BROWSER_KEY=""
ARG VITE_DEMO_MODE="false"
ARG VITE_DEMO_WHATSAPP=""
ENV VITE_MAPS_BROWSER_KEY=$VITE_MAPS_BROWSER_KEY
ENV VITE_DEMO_MODE=$VITE_DEMO_MODE
ENV VITE_DEMO_WHATSAPP=$VITE_DEMO_WHATSAPP

COPY package.json ./
COPY web/package.json ./web/
COPY server/package.json ./server/
RUN npm install

COPY shared ./shared
COPY web ./web
COPY server ./server

RUN npm run build

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080

COPY package.json ./
COPY web/package.json ./web/
COPY server/package.json ./server/
RUN npm install --omit=dev --workspace=server

COPY --from=builder /app/web/dist ./web/dist
COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/server/data ./server/data

EXPOSE 8080
CMD ["node", "server/dist/server/src/index.js"]
