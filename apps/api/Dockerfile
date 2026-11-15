FROM node:22-alpine AS builder
WORKDIR /app
RUN npm install -g pnpm@11
COPY pnpm-lock.yaml* pnpm-workspace.yaml package.json tsconfig.base.json .npmrc ./
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @tour/shared build
RUN pnpm --filter @tour/api build

FROM node:22-alpine AS runner
WORKDIR /app
RUN npm install -g pnpm@11
COPY --from=builder /app ./
EXPOSE 3000
CMD ["node", "apps/api/dist/main.js"]
