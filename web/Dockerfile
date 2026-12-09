# ============================================
# 智览 AI - Web 前端 Dockerfile
# 基于 Nginx 托管构建产物
# ============================================

# 构建阶段
FROM node:20-alpine AS builder
WORKDIR /app

COPY package.json ./
COPY apps/web/package.json ./apps/web/package.json

COPY . .
RUN npm install
RUN npm run build --workspace=apps/web

# 运行阶段
FROM nginx:alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
