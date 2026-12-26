FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts

COPY index.js security.js ./
COPY public ./public

USER node
EXPOSE 3000

CMD ["node", "index.js"]
