/**
 * 行情模块
 * 提供实时行情拉取、落库采集、查询接口、定时任务与 WebSocket 推送
 */

import { Module } from '@nestjs/common';
import { QuotesController } from './quotes.controller.js';
import { QuotesService } from './quotes.service.js';
import { QuotesGateway } from './quotes.gateway.js';

@Module({
  controllers: [QuotesController],
  providers: [QuotesService, QuotesGateway],
  exports: [QuotesService],
})
export class QuotesModule {}
