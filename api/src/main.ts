/**
 * ============================================
 * 智览 AI - NestJS 应用入口
 * ============================================
 * 功能：
 * 1. 创建 Nest 应用实例
 * 2. 注册全局中间件（Helmet、CORS、请求体解析、Cookie）
 * 3. 注册全局管道（参数校验）、拦截器（统一响应/日志）、过滤器（异常）
 * 4. 挂载 Swagger 文档
 * 5. 启动 HTTP 服务
 */

import { NestFactory } from '@nestjs/core';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';

import { AppModule } from './app.module.js';
import { TransformInterceptor } from './common/interceptors/transform.interceptor.js';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor.js';
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js';

/**
 * 启动函数
 * 从环境变量读取端口，默认 3001（与前端 Vite 默认端口区分）
 */
async function bootstrap() {
  // 创建 Nest 应用，启用 CORS 支持前端跨域请求
  const app = await NestFactory.create(AppModule, {
    cors: {
      origin: process.env.CORS_ORIGIN?.split(',') ?? ['http://localhost:3000'],
      credentials: true,
    },
  });

  // 安全响应头
  app.use(helmet());

  // Cookie 解析（JWT 可存放 cookie）
  app.use(cookieParser());

  // API 版本控制：URL 前缀 /api/v1
  app.setGlobalPrefix('api');
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: '1',
  });

  // 全局参数校验管道：自动校验 DTO 并剥离未定义字段
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: false,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // 全局拦截器：统一响应格式 + 请求日志（含 traceId）
  app.useGlobalInterceptors(new TransformInterceptor(), new LoggingInterceptor());

  // 全局异常过滤器：统一错误响应格式
  app.useGlobalFilters(new HttpExceptionFilter());

  // Swagger 文档配置
  const swaggerConfig = new DocumentBuilder()
    .setTitle('智览 AI API')
    .setDescription('金融研报/资讯自动化分析与推送平台接口文档')
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('docs', app, document);

  // 监听端口
  const port = Number(process.env.PORT ?? 3001);
  await app.listen(port);

  // 打印启动信息
  console.log(`🚀 API server running at http://localhost:${port}/api/v1`);
  console.log(`📚 Swagger docs at http://localhost:${port}/docs`);
}

bootstrap();
