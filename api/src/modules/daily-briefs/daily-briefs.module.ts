/**
 * 每日简报模块
 */

import { Module } from '@nestjs/common';
import { DailyBriefsService } from './daily-briefs.service.js';
import { DailyBriefsController } from './daily-briefs.controller.js';
import { QuotesModule } from '../quotes/quotes.module.js';

@Module({
  imports: [QuotesModule],
  controllers: [DailyBriefsController],
  providers: [DailyBriefsService],
  exports: [DailyBriefsService],
})
export class DailyBriefsModule {}
