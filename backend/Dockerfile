FROM node:22-alpine AS dependencies

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

FROM dependencies AS build

COPY prisma ./prisma
COPY src ./src
COPY tests ./tests
COPY tsconfig.json ./

RUN npx prisma generate
RUN npm run build

FROM node:22-alpine AS runtime

WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=build /app/dist/src ./dist/src
COPY --from=build /app/node_modules/.prisma/client ./node_modules/.prisma/client

USER node

EXPOSE 3000

CMD ["npm", "start"]
