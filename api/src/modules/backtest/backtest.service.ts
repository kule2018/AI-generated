/**
 * 简单策略回测服务
 * - MA 金叉/死叉策略(backtestMACross)
 * - 动量突破策略(backtestMomentum)
 * 数据源:quote_klines(DB),缺失时自动拉取回填
 */

import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { QuotesService } from '../quotes/quotes.service.js';
import { backtestMACross, backtestMomentum, type BacktestStats } from '../../utils/indicators.js';

export interface BacktestRequest {
  symbol: string;
  strategy: 'ma_cross' | 'momentum';
  days?: number;        // 回测区间(交易日数,默认 250)
  shortN?: number;      // ma_cross 短期均线
  longN?: number;       // ma_cross 长期均线
  lookback?: number;    // momentum 观察期
  threshold?: number;   // momentum 触发涨幅 %
  holdDays?: number;    // momentum 持有天数
}

export interface BacktestResult {
  symbol: string;
  strategy: string;
  params: Record<string, unknown>;
  stats: BacktestStats;
  trades: { date: string; side: 'buy' | 'sell'; price: number }[];
  equity: number[];   // 策略净值曲线
  benchmark: number[]; // 买入持有净值曲线(对照)
}

@Injectable()
export class BacktestService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly quotesService: QuotesService,
  ) {}

  async run(dto: BacktestRequest): Promise<BacktestResult> {
    const symbol = this.quotesService.normalizeSymbol(dto.symbol);
    if (!symbol) throw new Error(`无法识别代码: ${dto.symbol}`);
    const days = Math.min(Math.max(dto.days ?? 250, 60), 750);

    // 取日K(DB 优先,自动回填)
    const kline = await this.quotesService.getKline(symbol, days);
    if (kline.length < 30) throw new Error(`K线数据不足(仅 ${kline.length} 条),请先触发行情采集`);

    const dates = kline.map((k) => k.date);
    const closes = kline.map((k) => k.close);

    let result: { trades: { date: string; side: 'buy' | 'sell'; price: number }[]; equity: number[]; stats: BacktestStats };
    let params: Record<string, unknown> = {};

    if (dto.strategy === 'momentum') {
      params = { lookback: dto.lookback ?? 10, threshold: dto.threshold ?? 5, holdDays: dto.holdDays ?? 5 };
      result = backtestMomentum(dates, closes, dto.lookback ?? 10, dto.threshold ?? 5, dto.holdDays ?? 5);
    } else {
      params = { shortN: dto.shortN ?? 5, longN: dto.longN ?? 20 };
      result = backtestMACross(dates, closes, dto.shortN ?? 5, dto.longN ?? 20);
    }

    // 基准:买入持有净值
    const first = closes[0] || 1;
    const benchmark = closes.map((c) => Number((c / first).toFixed(4)));

    return {
      symbol,
      strategy: dto.strategy,
      params,
      stats: result.stats,
      trades: result.trades,
      equity: result.equity,
      benchmark,
    };
  }
}
