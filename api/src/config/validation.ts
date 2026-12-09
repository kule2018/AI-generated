/**
 * ============================================
 * 环境变量校验规则
 * ============================================
 * 使用 Zod 在启动时校验必需的环境变量，缺失则立即报错退出
 */

import { z } from 'zod';

/**
 * 环境变量校验 Schema
 * 仅将数据库连接串标记为必需，其余使用默认值
 *
 * 注：DATABASE_URL 需为 MySQL 连接串，
 * 形如 mysql://user:pass@localhost:3306/zhilan_ai
 */
export const validationSchema = z.object({
  DATABASE_URL: z
    .string()
    .min(1, 'DATABASE_URL 不能为空')
    .refine((value) => value.startsWith('mysql://'), {
      message: 'DATABASE_URL 必须为 MySQL 连接串（以 mysql:// 开头）',
    }),
  REDIS_URL: z.string().default('redis://localhost:6379/0'),
  JWT_SECRET: z.string().min(8, 'JWT_SECRET 长度至少 8 位'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  LLM_API_KEY: z.string().optional(),
  LLM_BASE_URL: z.string().url().optional(),
  LLM_MODEL: z.string().default('gpt-4o-mini'),
  EMBEDDING_API_KEY: z.string().optional(),
  EMBEDDING_BASE_URL: z.string().url().optional(),
  EMBEDDING_MODEL: z.string().default('text-embedding-3-small'),
  EMBEDDING_DIMENSION: z.string().default('1536'),
  // ---------- RustFS 对象存储 ----------
  RUSTFS_ENDPOINT: z.string().url().default('http://localhost:9000'),
  RUSTFS_ACCESS_KEY: z.string().min(1, 'RUSTFS_ACCESS_KEY 不能为空'),
  RUSTFS_SECRET_KEY: z.string().min(1, 'RUSTFS_SECRET_KEY 不能为空'),
  RUSTFS_BUCKET: z.string().default('zhilan-ai'),
  RUSTFS_REGION: z.string().default('us-east-1'),
  RUSTFS_URL_EXPIRES: z.string().default('3600'),
  RUSTFS_AUTO_CREATE_BUCKET: z.string().default('true'),
  PORT: z.string().default('3001'),
});
