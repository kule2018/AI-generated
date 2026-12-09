/**
 * ============================================
 * 请求日志拦截器
 * ============================================
 * 记录每个 HTTP 请求的 method、path、耗时、traceId
 * 便于链路追踪与问题定位
 */

import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { Request } from 'express';
import { v4 as uuidv4 } from 'uuid';

// traceId 在请求头中的字段名
const TRACE_ID_HEADER = 'x-trace-id';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger(LoggingInterceptor.name);

  /**
   * 拦截请求，生成 traceId，记录请求开始与结束
   * @param context - 执行上下文
   * @param next - 调用处理程序
   * @returns 原始响应 Observable
   */
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();

    // 优先使用前端传入的 traceId，否则生成新的 UUID
    const traceId = (request.headers[TRACE_ID_HEADER] as string) || uuidv4();
    request.headers[TRACE_ID_HEADER] = traceId;

    const { method, originalUrl } = request;
    const start = Date.now();

    this.logger.log(`[${traceId}] => ${method} ${originalUrl}`);

    return next.handle().pipe(
      tap(() => {
        const duration = Date.now() - start;
        this.logger.log(`[${traceId}] <= ${method} ${originalUrl} ${duration}ms`);
      }),
    );
  }
}
