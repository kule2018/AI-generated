/**
 * 行情控制器
 * - 实时快照 / DB 快照 / 日K / 快照历史 / 手动采集
 */

import { Controller, Get, Post, Query, Body, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { QuotesService, DEFAULT_SYMBOLS } from './quotes.service.js';
import { AuthGuard } from '../../common/guards/auth.guard.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { Permissions } from '../../common/decorators/permissions.decorator.js';

@ApiTags('实时行情')
@Controller('quotes')
@UseGuards(AuthGuard, PermissionsGuard)
@ApiBearerAuth()
export class QuotesController {
  constructor(private readonly quotesService: QuotesService) {}

  /** 实时快照(直接从腾讯拉取,与前端直连同一数据源) */
  @Get('quote')
  @Permissions('quotes:read')
  @ApiOperation({ summary: '实时快照(腾讯)' })
  async quote(@Query('symbols') symbols?: string) {
    const list = symbols?.split(',').filter(Boolean) ?? DEFAULT_SYMBOLS;
    return this.quotesService.fetchTencentQuotes(list);
  }

  /** DB 最新快照(定时采集落库的数据) */
  @Get('snapshot')
  @Permissions('quotes:read')
  @ApiOperation({ summary: '最新快照(DB)' })
  async snapshot(@Query('symbols') symbols?: string) {
    const list = symbols?.split(',').filter(Boolean) ?? DEFAULT_SYMBOLS;
    return this.quotesService.getLatestSnapshots(list);
  }

  /** 日K线(DB 优先,缺失实时拉取) */
  @Get('kline')
  @Permissions('quotes:read')
  @ApiOperation({ summary: '日K线' })
  async kline(@Query('symbol') symbol: string, @Query('days') days?: string) {
    return this.quotesService.getKline(symbol, days ? Number(days) : 120);
  }

  /** 历史快照(盘中轮询序列) */
  @Get('history')
  @Permissions('quotes:read')
  @ApiOperation({ summary: '快照历史' })
  async history(@Query('symbol') symbol: string, @Query('hours') hours?: string) {
    return this.quotesService.getSnapshotHistory(symbol, hours ? Number(hours) : 24);
  }

  /** 手动触发采集(快照 + 日K) */
  @Post('collect')
  @Permissions('quotes:write')
  @ApiOperation({ summary: '手动触发采集' })
  async collect(@Body() dto: { symbols?: string[] }) {
    return this.quotesService.collectAll(dto?.symbols ?? DEFAULT_SYMBOLS);
  }

  /** 技术指标(MA/RSI/MACD/BOLL) */
  @Get('indicators')
  @Permissions('quotes:read')
  @ApiOperation({ summary: '技术指标(MA/RSI/MACD/BOLL)' })
  async indicators(@Query('symbol') symbol: string, @Query('days') days?: string) {
    return this.quotesService.getIndicators(symbol, days ? Number(days) : 120);
  }

  /** 异动检测(放量/跳空/拉升) */
  @Get('anomalies')
  @Permissions('quotes:read')
  @ApiOperation({ summary: '异动检测' })
  async anomalies(@Query('symbols') symbols?: string) {
    const list = symbols?.split(',').filter(Boolean) ?? DEFAULT_SYMBOLS;
    return this.quotesService.detectAnomalies(list);
  }

  /** 清理 N 天前快照 */
  @Post('cleanup')
  @Permissions('quotes:write')
  @ApiOperation({ summary: '清理历史快照' })
  async cleanup(@Body() dto: { days?: number }) {
    return this.quotesService.cleanupSnapshots(dto?.days ?? 90);
  }

  /** 定时任务配置:读取 */
  @Get('cron-config')
  @Permissions('quotes:read')
  @ApiOperation({ summary: '定时任务配置' })
  async getCronConfig() {
    return this.quotesService.getCronConfig();
  }

  /** 定时任务配置:保存并热重载 */
  @Post('cron-config')
  @Permissions('quotes:write')
  @ApiOperation({ summary: '保存定时任务配置并热重载' })
  async saveCronConfig(@Body() dto: Record<string, unknown>) {
    return this.quotesService.saveCronConfig(dto);
  }

  /** Tushare Pro 配置:读取(是否配置 / 启用 / 脱敏 token) */
  @Get('tushare-config')
  @Permissions('quotes:read')
  @ApiOperation({ summary: 'Tushare 配置读取' })
  async getTushareConfig() {
    return this.quotesService.getTushareConfig();
  }

  /** Tushare Pro 配置:保存(token + 启用) */
  @Post('tushare-config')
  @Permissions('quotes:write')
  @ApiOperation({ summary: 'Tushare 配置保存' })
  async saveTushareConfig(@Body() dto: { token?: string; enabled?: boolean }) {
    return this.quotesService.saveTushareConfig(dto);
  }

  /** Tushare Pro 代理(实时行情 / 日线 / 资金流等) */
  @Post('tushare')
  @Permissions('quotes:read')
  @ApiOperation({ summary: 'Tushare 代理(api_name + params)' })
  async tushare(@Body() dto: { apiName: string; params?: Record<string, any> }) {
    return this.quotesService.callTushare(dto.apiName, dto.params ?? {});
  }
}
