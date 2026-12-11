# 智览 AI · 金融情报自动化分析与推送平台

> 基于 AI Agent 架构的金融研报/资讯自动化采集、向量检索、聚类分析、研报生成与每日简报推送系统。

本仓库包含**完整可运行的前后端工程**，严格依据 `规范/` 目录下的架构文档与 `ui/` 目录下的界面稿实现，所有代码均附详细中文注释。

---

## 一、系统架构概览

```
┌──────────────┐      ┌────────────────────────────────────────────┐
│   Vue3 Web   │──────▶│              NestJS API (3001)              │
│  (ElementUI) │◀──────│  Auth·Users·Documents·Reports·Clusters...  │
└──────────────┘      └───┬───────────────┬───────────┬────────────┘
                          │              │           │
                  ┌───────▼──┐    ┌──────▼──────┐  ┌─▼──────────┐
                  │  MySQL   │    │   Redis     │  │  RustFS    │
                  │   8.0    │    │ 缓存/队列   │  │ S3 对象存储│
                  └──────────┘    └─────────────┘  └────────────┘
                          │
                  ┌───────▼──────────┐
                  │  LLM / Embedding │  (OpenAI 兼容接口)
                  └──────────────────┘
```

### 技术栈
| 层 | 技术 |
|----|------|
| 前端 | Vue3 + Vite + Pinia + Vue-Router + Element Plus + ECharts |
| 后端 | NestJS + Prisma + BullMQ(预留) + Passport/JWT |
| 数据库 | MySQL 8.0（utf8mb4 / InnoDB，JSON 列存向量 + 应用层余弦重排） |
| 对象存储 | RustFS（S3 兼容协议，文件/附件统一托管） |
| 缓存/队列 | Redis + BullMQ（预留重计算任务迁移） |
| AI | 任意 OpenAI 兼容接口（LLM 生成、Embedding 向量化） |

---

## 二、目录结构

```
.
├── prisma/                 # 数据库 Schema、迁移、种子数据
│   ├── schema.prisma       # 数据模型（唯一真相源）
│   ├── seed.ts             # 初始化管理员/角色/配置
│   └── migrations/         # SQL 迁移（含 FULLTEXT+ngram、JSON 向量列、外键约束）
├── apps/
│   ├── api/                # NestJS 后端
│   │   └── src/
│   │       ├── common/     # 守卫、拦截器、过滤器、DTO、PrismaService
│   │       ├── config/     # 全局配置与校验
│   │       ├── modules/    # auth/users/departments/roles/documents/
│   │       │               #   reports/daily-briefs/clusters/search/system/agents/storage
│   │       └── main.ts     # 应用入口
│   └── web/                # Vue3 前端
│       └── src/
│           ├── api/        # API 封装
│           ├── components/ # 布局、EChart 封装
│           ├── pages/      # 6 大页面（工作台/简报/研报/详情/聚类/监控/配置）
│           ├── stores/     # Pinia 状态
│           ├── router/     # 路由
│           └── types/      # 类型定义
├── docker-compose.yml      # 本地开发（MySQL + RustFS + Redis）
├── docker-compose.prod.yml # 生产编排（含 API + Web + MySQL + RustFS）
└── docs/                   # 文档
```

---

## 三、快速开始（本地开发）

### 1. 启动基础设施
```bash
# 启动 MySQL + RustFS + Redis
docker compose up -d
```

### 2. 配置环境变量
```bash
cp .env.development.example .env.development
cp apps/web/.env.development.example apps/web/.env.development
# 按需填写 LLM_API_KEY / DATABASE_URL 等
```

### 3. 安装依赖并初始化数据库
```bash
npm install
npm run db:generate      # 生成 Prisma 客户端
npm run db:migrate       # 执行迁移
npm run db:seed          # 写入种子数据（admin / 123456）
```

### 4. 启动前后端
```bash
npm run dev              # 同时启动 API(3001) 与 Web(3000)
```
浏览器访问 http://localhost:3000 ，使用 `admin / 123456` 登录。

> Swagger 文档： http://localhost:3001/docs

---

## 四、生产部署
```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d
```
Web 通过 80 端口暴露，API 隐藏在内网，由 Nginx 反向代理 `/api`。

---

## 五、核心业务流程

1. **采集**：Agent 定时（Cron）从 `crawler_sites` 抓取新闻 -> 写入 `documents`，并生成 embedding 向量。
2. **聚类**：余弦相似度 + 贪心分簇算法聚合主题，写入 `clusters` / `cluster_items`。
3. **研报生成**：LLM 综合多文档生成深度研报，关联引用来源。
4. **每日简报**：聚合要闻 TOP5、研报、行业动态、市场情绪，按日期生成。
5. **智能搜索**：关键词 + 语义向量混合检索（无 embedding 服务时自动退化为关键词搜索）。

> 详见 `docs/specs/architecture.md`。

---

## 六、权限模型（RBAC）
- `User` — `Role` — `Permission` 三层关联。
- `AuthGuard` 校验 JWT，`PermissionsGuard` 校验接口权限码。
- 默认管理员 `admin` 拥有全部权限。

## 七、说明与扩展点
- 聚类与向量化计算已预留迁移至 BullMQ 独立 Worker 的结构。
- 真实爬虫、LLM 生成、向量化调用处已标注 `TODO`，接入对应服务即可运行。
- 全部代码均含详细中文注释，便于二次开发与审计。
