/**
 * API 冒烟测试示例
 * 使用 Vitest + Supertest 验证核心接口连通性
 * 运行：npm run test --workspace=apps/api
 */

import { describe, it, expect, beforeAll } from 'vitest';

describe('Auth Module (e2e)', () => {
  const baseUrl = process.env.API_BASE_URL ?? 'http://localhost:3001/api/v1';

  it('登录接口应返回 accessToken', async () => {
    // 该测试依赖 seed 脚本创建的 admin/123456 账号与运行中的服务
    const response = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: '123456' }),
    });
    const json = await response.json();
    expect(json.code).toBe(0);
    expect(json.data.accessToken).toBeTypeOf('string');
  });
});
