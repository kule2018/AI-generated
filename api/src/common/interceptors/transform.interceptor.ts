/**
 * ============================================
 * 统一响应格式拦截器
 * ============================================
 * 将 Controller 返回的数据统一包装为 { code, message, data, ...分页字段 }
 */

import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

export interface PaginatedResult<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
}

@Injectable()
export class TransformInterceptor implements NestInterceptor {
  /**
   * 拦截响应数据并统一包装
   * @param context - 执行上下文
   * @param next - 调用处理程序
   * @returns 包装后的响应体 Observable
   */
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      map((value) => {
        // 如果控制器已经返回标准格式，则直接透传
        if (value && typeof value === 'object' && 'code' in value && 'message' in value) {
          return value;
        }

        // 分页结果：包含 data + total + page + limit
        if (
          value &&
          typeof value === 'object' &&
          'data' in value &&
          'total' in value &&
          'page' in value &&
          'limit' in value
        ) {
          const result = value as PaginatedResult<unknown>;
          return {
            code: 0,
            message: 'success',
            data: result.data,
            total: result.total,
            page: result.page,
            limit: result.limit,
          };
        }

        // 普通对象或数组
        return {
          code: 0,
          message: 'success',
          data: value,
        };
      }),
    );
  }
}
