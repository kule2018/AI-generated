/**
 * ============================================
 * 全局 HTTP 异常过滤器
 * ============================================
 * 捕获所有 HTTP 异常与未知错误，统一返回 { code, message, data }
 */

import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  /**
   * 异常处理方法
   * @param exception - 捕获到的异常对象
   * @param host - 参数主机对象
   */
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    // 判断是否为 NestJS 标准 HttpException
    const isHttpException = exception instanceof HttpException;

    const status = isHttpException
      ? exception.getStatus()
      : HttpStatus.INTERNAL_SERVER_ERROR;

    const exceptionResponse = isHttpException ? exception.getResponse() : null;

    // 提取错误消息，兼容 string 与对象形式
    let message = '服务器内部错误';
    if (typeof exceptionResponse === 'string') {
      message = exceptionResponse;
    } else if (exceptionResponse && typeof exceptionResponse === 'object') {
      const res = exceptionResponse as { message?: string | string[] };
      message = Array.isArray(res.message) ? res.message.join(', ') : (res.message ?? message);
    }

    // 参数校验失败时返回 400 错误码
    const code = status === HttpStatus.BAD_REQUEST ? 400 : status;

    // 记录错误日志
    this.logger.error(
      `${request.method} ${request.originalUrl} ${status} - ${message}`,
      exception instanceof Error ? exception.stack : undefined,
    );

    // 返回统一格式
    response.status(status).json({
      code,
      message,
      data: null,
    });
  }
}
