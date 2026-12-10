FROM node:22-slim
RUN apt-get update && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /usr/src/app

COPY package*.json ./
RUN npm ci

COPY . .
RUN DATABASE_URL="mongodb://localhost:27017/x" npx prisma generate && npm run build

# En Mongo no hay migraciones: db push crea las colecciones e índices
CMD ["sh", "-c", "npx prisma db push --skip-generate && node dist/main"]
