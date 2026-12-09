/**
 * 爬虫模块
 */

import { Module } from '@nestjs/common';
import { CrawlerController } from './crawler.controller.js';
import { CrawlerService } from './crawler.service.js';

@Module({
  controllers: [CrawlerController],
  providers: [CrawlerService],
  exports: [CrawlerService],
})
export class CrawlerModule {}
