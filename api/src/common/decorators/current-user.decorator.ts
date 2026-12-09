/**
 * ============================================
 * CurrentUser 装饰器
 * ============================================
 * 用于从请求对象中提取当前登录用户信息
 * 配合 AuthGuard 使用，controller 方法参数中直接获取
 */

import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Request } from 'express';

/**
 * 当前登录用户上下文类型
 */
export interface CurrentUserPayload {
  id: string;
  username: string;
  roles: string[];
  departmentId?: string;
}

// 扩充 Express Request，挂载 user 字段，解决 TS2339: Property 'user' does not exist
declare module 'express' {
  interface Request {
    user?: CurrentUserPayload;
  }
}

/**
 * 创建 CurrentUser 参数装饰器
 * 从 HTTP 请求的 user 属性（由 AuthGuard 写入）读取当前用户信息
 */
export const CurrentUser = createParamDecorator(
  (data: keyof CurrentUserPayload | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest<Request>();
    const user = request.user as CurrentUserPayload | undefined;

    if (!user) {
      return undefined;
    }

    // 如果传入字段名，则返回对应字段；否则返回整个用户对象
    return data ? user[data] : user;
  },
);
