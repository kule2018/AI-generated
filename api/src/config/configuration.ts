/**
 * ============================================
 * 全局配置对象
 * ============================================
 * 将环境变量组织为结构化配置，供各模块通过 ConfigService 注入使用
 */

export default () => ({
  // 服务端口
  port: Number(process.env.PORT ?? 3001),

  // 数据库配置（MySQL 8.0）
  // 连接串格式：mysql://用户:密码@主机:3306/库名?connection_limit=10
  database: {
    url: process.env.DATABASE_URL,
  },

  // Redis 配置（缓存 + 队列）
  redis: {
    url: process.env.REDIS_URL,
  },

  // JWT 认证配置
  jwt: {
    secret: process.env.JWT_SECRET ?? 'dev-secret',
    expiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
  },

  // 大语言模型配置
  llm: {
    apiKey: process.env.LLM_API_KEY,
    baseUrl: process.env.LLM_BASE_URL ?? 'https://api.openai.com/v1',
    model: process.env.LLM_MODEL ?? 'gpt-4o-mini',
  },

  // 向量嵌入模型配置
  embedding: {
    apiKey: process.env.EMBEDDING_API_KEY,
    baseUrl: process.env.EMBEDDING_BASE_URL ?? 'https://api.openai.com/v1',
    model: process.env.EMBEDDING_MODEL ?? 'text-embedding-3-small',
    dimension: Number(process.env.EMBEDDING_DIMENSION ?? 1536),
  },

  // Tushare Pro 行情代理 Token(环境变量兜底,运行时可在前端「实时行情 → Tushare 设置」覆盖)
  tushare: {
    token: process.env.TUSHARE_TOKEN,
  },

  /**
   * 对象存储配置（RustFS，S3 兼容协议）
   *
   * RustFS 默认 API 端口为 9000，控制台为 9001。
   * region 对自建存储无实际意义，仅用于 SigV4 签名计算，保持前后端一致即可。
   */
  storage: {
    /** RustFS 服务端点，如 http://localhost:9000 */
    endpoint: process.env.RUSTFS_ENDPOINT ?? 'http://localhost:9000',
    /** 访问密钥 */
    accessKey: process.env.RUSTFS_ACCESS_KEY ?? '',
    /** 密钥 */
    secretKey: process.env.RUSTFS_SECRET_KEY ?? '',
    /** 默认存储桶 */
    bucket: process.env.RUSTFS_BUCKET ?? 'zhilan-ai',
    /** 签名区域（占位值） */
    region: process.env.RUSTFS_REGION ?? 'us-east-1',
    /** 预签名 URL 默认有效期（秒） */
    urlExpiresIn: Number(process.env.RUSTFS_URL_EXPIRES ?? 3600),
    /** 启动时自动创建缺失的桶 */
    autoCreateBucket: process.env.RUSTFS_AUTO_CREATE_BUCKET !== 'false',
  },
});
