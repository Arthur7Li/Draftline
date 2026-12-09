FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

ENV PORT=8787
ENV DATA_DIR=/app/data
ENV DIST_DIR=/app/dist

VOLUME ["/app/data"]
EXPOSE 8787

CMD ["npm", "start"]
