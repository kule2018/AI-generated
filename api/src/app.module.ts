/**
 * ============================================
 * 智览 AI - 根模块
 * ============================================
 * 功能：聚合所有全局配置、公共基础设施、业务模块
 */

import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';

import configuration from './config/configuration.js';
import { validationSchema } from './config/validation.js';

import { PrismaModule } from './common/prisma/prisma.module.js';
import { QueueModule } from './queue/queue.module.js';
import { CronRegistryModule } from './common/crons/cron-registry.service.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { DepartmentsModule } from './modules/departments/departments.module.js';
import { RolesModule } from './modules/roles/roles.module.js';
import { DocumentsModule } from './modules/documents/documents.module.js';
import { ReportsModule } from './modules/reports/reports.module.js';
import { DailyBriefsModule } from './modules/daily-briefs/daily-briefs.module.js';
import { ClustersModule } from './modules/clusters/clusters.module.js';
import { SearchModule } from './modules/search/search.module.js';
import { SystemModule } from './modules/system/system.module.js';
import { AgentsModule } from './modules/agents/agents.module.js';
import { ModelConfigModule } from './modules/model-config/model-config.module.js';
import { StorageModule } from './modules/storage/storage.module.js';
import { QuotesModule } from './modules/quotes/quotes.module.js';
import { AlertsModule } from './modules/alerts/alerts.module.js';
import { CrawlerModule } from './modules/crawler/crawler.module.js';
import { BacktestModule } from './modules/backtest/backtest.module.js';

@Module({
  imports: [
    // 全局配置模块：加载 .env 并校验环境变量
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      // 使用 Zod schema 校验环境变量（@nestjs/config 的 validate 回调接收原始 env 并返回校验后的配置）
      validate: (config) => validationSchema.parse(config),
      envFilePath: ['.env.development', '.env.production', '.env'],
    }),

    // 定时任务模块：用于定时采集、生成简报、告警扫描
    ScheduleModule.forRoot(),

    // BullMQ 队列(Redis 可用时异步执行,否则自动降级同步)
    QueueModule,
    // 定时任务注册表(各模块 reload 回调统一管理)
    CronRegistryModule,

    // 基础设施
    PrismaModule,
    // 对象存储（RustFS，S3 兼容协议）
    StorageModule,

    // 业务模块
    AuthModule,
    UsersModule,
    DepartmentsModule,
    RolesModule,
    DocumentsModule,
    ReportsModule,
    DailyBriefsModule,
    ClustersModule,
    SearchModule,
    SystemModule,
    AgentsModule,
    ModelConfigModule,
    // 扩展模块:实时行情 / 价格告警 / 数据采集 / 策略回测
    QuotesModule,
    AlertsModule,
    CrawlerModule,
    BacktestModule,
  ],
})
export class AppModule {}
