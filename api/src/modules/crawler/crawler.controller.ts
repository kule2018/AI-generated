/**
 * 爬虫控制器
 * 手动触发全量采集
 */

import { Controller, Post, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { CrawlerService } from './crawler.service.js';
import { AuthGuard } from '../../common/guards/auth.guard.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { Permissions } from '../../common/decorators/permissions.decorator.js';

@ApiTags('数据采集')
@Controller('crawler')
@UseGuards(AuthGuard, PermissionsGuard)
@ApiBearerAuth()
export class CrawlerController {
  constructor(private readonly crawlerService: CrawlerService) {}

  @Post('run')
  @Permissions('agents:write')
  @ApiOperation({ summary: '触发全量采集(crawler_sites 配置的站点)' })
  run() {
    return this.crawlerService.crawlAll();
  }
}
