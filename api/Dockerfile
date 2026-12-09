# ============================================
# 智览 AI - API 服务 Dockerfile
# 多阶段构建：依赖安装 -> 构建 -> 运行
# 注意：使用 Debian (bookworm-slim) 基础镜像，避免 Alpine(musl) 下
#       Prisma 引擎缺少 libssl.so.1.1 导致无法加载的问题。
#       必须安装 openssl，否则 Prisma 运行时无法识别 OpenSSL 版本
#       （默认退化到 openssl-1.1.x，与生成的 3.0.x 引擎不匹配）。
# ============================================

# 构建阶段
FROM node:20-bookworm-slim AS builder
WORKDIR /app

# 原生模块（如 bcrypt）编译所需工具链 + openssl（供 Prisma 引擎版本识别）
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ openssl \
  && rm -rf /var/lib/apt/lists/*

# 复制根与 api 配置
COPY package.json ./
COPY apps/api/package.json ./apps/api/package.json
COPY prisma ./prisma

RUN npm install -g pnpm@9 || true

# 安装依赖（使用 npm workspaces）
COPY . .
RUN npm install

# 生成 Prisma 客户端并编译
RUN npx prisma generate
RUN npm run build --workspace=apps/api

# 运行阶段
FROM node:20-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production

# openssl 供 Prisma Client 在运行时正确识别引擎版本
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/api/package.json ./apps/api/package.json
COPY --from=builder /app/prisma ./prisma

EXPOSE 3001
CMD ["node", "apps/api/dist/main.js"]
