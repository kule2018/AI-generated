/**
 * 回测模块
 */

import { Module } from '@nestjs/common';
import { BacktestController } from './backtest.controller.js';
import { BacktestService } from './backtest.service.js';
import { QuotesModule } from '../quotes/quotes.module.js';

@Module({
  imports: [QuotesModule],
  controllers: [BacktestController],
  providers: [BacktestService],
})
export class BacktestModule {}
