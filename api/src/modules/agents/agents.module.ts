/**
 * Agent 任务模块
 * 提供任务列表、详情、手动触发接口（实际调度逻辑在 agents.service.ts）
 */

import { Module } from '@nestjs/common';
import { AgentsService } from './agents.service.js';
import { AgentsController } from './agents.controller.js';
import { DocumentsService } from '../documents/documents.service.js';
import { DailyBriefsService } from '../daily-briefs/daily-briefs.service.js';
import { ClustersService } from '../clusters/clusters.service.js';
import { ReportsService } from '../reports/reports.service.js';
import { SystemService } from '../system/system.service.js';
import { CrawlerModule } from '../crawler/crawler.module.js';
import { QuotesModule } from '../quotes/quotes.module.js';

@Module({
  imports: [CrawlerModule, QuotesModule],
  controllers: [AgentsController],
  providers: [
    AgentsService,
    DocumentsService,
    DailyBriefsService,
    ClustersService,
    ReportsService,
    SystemService,
  ],
  exports: [AgentsService],
})
export class AgentsModule {}
