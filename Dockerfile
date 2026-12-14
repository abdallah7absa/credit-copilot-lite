FROM node:24-slim
# The Prisma migration engine needs OpenSSL.
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
# Keep npm's download cache between builds, so a dependency change only downloads what changed.
RUN --mount=type=cache,target=/root/.npm npm ci
COPY backend backend
COPY frontend frontend
COPY corpus corpus
RUN npm run build && mkdir -p data && chown -R node:node data
USER node
EXPOSE 3000
CMD ["sh", "-c", "npm run migrate -w backend && npm run start"]
