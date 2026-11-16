# ---- deps: install all dependencies (dev deps needed for the TypeScript build)
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
# Skip mongodb-memory-server's binary download — it's only used by tests.
ENV MONGOMS_DISABLE_POSTINSTALL=1
RUN npm ci --no-audit --no-fund

# ---- build: compile TypeScript → dist/
FROM deps AS build
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

# ---- runtime: small image, non-root user
FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
USER node
EXPOSE 4200
CMD ["node", "dist/server.js"]
