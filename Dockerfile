FROM node:24-slim
RUN apt-get update && apt-get install -y openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY . .
RUN npm ci && npx prisma generate
ENV NODE_ENV=production
CMD ["sh", "-c", "npx prisma migrate deploy && exec node apps/server/src/server.js"]
