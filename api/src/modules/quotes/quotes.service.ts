/**
 * 行情服务(后端版)
 * - 从腾讯免费行情源拉取实时快照 / 日K线(接口逻辑与前端 src/utils/quotes.ts 一致)
 * - 定时采集落库:quote_snapshots(盘中轮询)、quote_klines(收盘后日K)
 * - 提供查询:最新快照、K线(DB 优先,缺失时实时拉取并回填)
 *
 * 数据源:https://qt.gtimg.cn(GBK) / https://web.ifzq.gtimg.cn(日K,JSON)
 * 涨跌口径:涨=红、跌=绿(中国市场惯例,展示层负责上色)
 */

import { BadRequestException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { CronRegistryService } from '../../common/crons/cron-registry.service.js';
import { QueueService } from '../../queue/queue.service.js';
import { QuotesGateway } from './quotes.gateway.js';
import { QuoteDTO, KlineDTO, CollectResult } from './quotes.types.js';

/** 默认采集标的(与前端默认自选一致,含三大指数) */
export const DEFAULT_SYMBOLS = [
  'sh000001', // 上证指数
  'sz399001', // 深证成指
  'hkHSI',    // 恒生指数
  'usIXIC',   // 纳斯达克综合
  'sh600519', // 贵州茅台
  'sz000001', // 平安银行
  'sz300750', // 宁德时代
  'hk00700',  // 腾讯控股
  'hk03690',  // 美团-W
  'usAAPL',   // 苹果
  'usNVDA',   // 英伟达
  'usTSLA',   // 特斯拉
];

/** 定时任务默认配置(秒) */
export const CRON_DEFAULTS = {
  quote_snapshot_interval: 300,  // 快照采集间隔(秒),默认 5 分钟
  quote_kline_time: '16:30',     // 日K采集时刻(北京时间,每日)
  alert_check_interval: 60,      // 告警扫描间隔(秒)
  anomaly_scan_interval: 300,    // 异动扫描间隔(秒)
  cleanup_interval: 86400,       // 快照清理间隔(秒),默认每日
};

@Injectable()
export class QuotesService implements OnModuleInit {
  private readonly logger = new Logger(QuotesService.name);
  /** 防并发采集标志 */
  private collecting = false;
  /** 日K每日是否已执行(避免同一时刻重复采集) */
  private dailyKlineDone = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly queueService: QueueService,
    private readonly gateway: QuotesGateway,
    private readonly scheduler: SchedulerRegistry,
    private readonly cronRegistry: CronRegistryService,
  ) {}

  /** 注册 BullMQ 任务处理器 + 动态注册定时任务(读 system_configs.extra 配置) */
  async onModuleInit() {
    this.queueService.register('quote-collect', async (payload: { symbols?: string[] }) => {
      const result = await this.runCollectAll(payload?.symbols ?? DEFAULT_SYMBOLS);
      this.gateway.broadcastCollect(result);
      return result;
    });
    this.cronRegistry.register(() => this.reloadCrons());
    await this.reloadCrons();
  }

  /** 读取定时配置 */
  async getCronConfig(): Promise<Record<string, unknown>> {
    const row = await this.prisma.systemConfig.findUnique({ where: { id: 'default' } });
    const extra = (row?.extra as any) ?? {};
    return {
      quote_snapshot_interval: Number(extra.quote_snapshot_interval ?? CRON_DEFAULTS.quote_snapshot_interval),
      quote_kline_time: String(extra.quote_kline_time ?? CRON_DEFAULTS.quote_kline_time),
      alert_check_interval: Number(extra.alert_check_interval ?? CRON_DEFAULTS.alert_check_interval),
      anomaly_scan_interval: Number(extra.anomaly_scan_interval ?? CRON_DEFAULTS.anomaly_scan_interval),
      cleanup_interval: Number(extra.cleanup_interval ?? CRON_DEFAULTS.cleanup_interval),
    };
  }

  /** 保存定时配置并热重载 */
  async saveCronConfig(dto: Record<string, unknown>): Promise<Record<string, unknown>> {
    const row = await this.prisma.systemConfig.findUnique({ where: { id: 'default' } });
    const prev = (row?.extra as any) ?? {};
    const extra: Record<string, unknown> = { ...prev };
    for (const key of ['quote_snapshot_interval', 'quote_kline_time', 'alert_check_interval', 'anomaly_scan_interval', 'cleanup_interval'] as const) {
      if (dto[key] !== undefined) extra[key] = dto[key];
    }
    await this.prisma.systemConfig.upsert({
      where: { id: 'default' },
      create: { id: 'default', extra: extra as object },
      update: { extra: extra as object },
    });
    // 统一重载所有注册的定时任务(行情 + 告警)
    await this.cronRegistry.reloadAll();
    return this.getCronConfig();
  }

  /**
   * 热重载定时任务(SchedulerRegistry 动态注册,interval 方案,零新依赖)
   */
  async reloadCrons(): Promise<void> {
    // 清理旧任务
    for (const name of ['quote-snapshot', 'quote-kline', 'quote-anomaly', 'quote-cleanup']) {
      try { this.scheduler.deleteInterval(name); } catch { /* 不存在则忽略 */ }
    }
    const cfg = await this.getCronConfig();

    // 快照采集
    this.scheduler.addInterval('quote-snapshot', setInterval(
      () => { void this.cronCollectSnapshots(); },
      Number(cfg.quote_snapshot_interval) * 1000,
    ));
    // 日K采集:每分钟检查是否到达配置时刻(每日一次)
    this.dailyKlineDone = false;
    this.scheduler.addInterval('quote-kline', setInterval(
      () => { void this.maybeCollectDailyKlines(String(cfg.quote_kline_time)); },
      60_000,
    ));
    // 异动扫描
    this.scheduler.addInterval('quote-anomaly', setInterval(
      () => { void this.cronAnomalyScan(); },
      Number(cfg.anomaly_scan_interval) * 1000,
    ));
    // 快照清理
    this.scheduler.addInterval('quote-cleanup', setInterval(
      () => { void this.cronCleanupSnapshots(); },
      Number(cfg.cleanup_interval) * 1000,
    ));

    this.logger.log(`定时任务已配置: 快照${cfg.quote_snapshot_interval}s / 日K ${cfg.quote_kline_time} / 告警${cfg.alert_check_interval}s / 异动${cfg.anomaly_scan_interval}s / 清理${cfg.cleanup_interval}s`);
  }

  /** 到达配置时刻则采集日K(每日一次) */
  private async maybeCollectDailyKlines(time: string): Promise<void> {
    const now = new Date();
    const [h, m] = String(time).split(':').map((x) => Number(x) || 0);
    if (now.getHours() === h && now.getMinutes() === m) {
      if (this.dailyKlineDone) return;
      this.dailyKlineDone = true;
      await this.cronCollectKlines();
    } else if (this.dailyKlineDone && (now.getHours() !== h || now.getMinutes() !== m)) {
      // 跨过配置时刻后重置(第二天可再次执行)
      this.dailyKlineDone = false;
    }
  }

  /* ══════════════════════ 代码规范化 ══════════════════════ */

  /** 用户输入 → 规范代码(600519→sh600519、700→hk00700、AAPL→usAAPL) */
  normalizeSymbol(input: string): string | null {
    if (!input) return null;
    let s = String(input).trim().toLowerCase();
    if (!s) return null;
    s = s.replace(/\.(sh|sz|bj|hk|us|oq|n|ss|shenzhen|shanghai|beijing)$/, '');
    const m = s.match(/^(sh|sz|bj|hk|us)(\d{5,6}|[a-z]{1,10})$/);
    if (m) return `${m[1]}${m[1] === 'us' ? m[2].toUpperCase() : m[2]}`;
    if (/^\d{4,6}$/.test(s)) {
      if (s.length === 5) return `hk${s}`;
      if (s.length === 6) {
        const h = s.charAt(0);
        if (h === '6' || h === '9' || h === '5') return `sh${s}`;
        if (h === '0' || h === '3') return `sz${s}`;
        if (h === '4' || h === '8') return `bj${s}`;
      }
      return null;
    }
    if (/^[a-z]{1,10}$/.test(s)) return `us${s.toUpperCase()}`;
    return null;
  }

  /** 规范代码 → { market, code } */
  parseSymbol(symbol: string): { market: 'A' | 'HK' | 'US'; code: string } | null {
    const m = String(symbol).match(/^(sh|sz|bj|hk|us)(.+)$/);
    if (!m) return null;
    const prefix = m[1];
    const code = m[2].toUpperCase();
    if (prefix === 'hk') return { market: 'HK', code };
    if (prefix === 'us') return { market: 'US', code };
    return { market: 'A', code };
  }

  /* ══════════════════════ 实时拉取(腾讯) ══════════════════════ */

  private async fetchGBKText(url: string): Promise<string> {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = await res.arrayBuffer();
    return new TextDecoder('gbk').decode(buf);
  }

  /**
   * 拉取多只股票实时快照(腾讯)
   * 字段口径:A股 [36]量=手、[37]额=万元;港股 [36]=股、[37]=港元;美股 [36]=股、[37]=美元
   */
  async fetchTencentQuotes(rawSymbols: string[]): Promise<QuoteDTO[]> {
    const symbols = [...new Set(rawSymbols.map((s) => this.normalizeSymbol(s)).filter((s): s is string => !!s))];
    if (symbols.length === 0) return [];
    const text = await this.fetchGBKText(`https://qt.gtimg.cn/q=${symbols.join(',')}`);

    const out: QuoteDTO[] = [];
    for (const sym of symbols) {
      const match = text.match(new RegExp(`v_${sym}="([^"]*)"`));
      if (!match) continue;
      const p = match[1].split('~');
      if (p.length < 39 || !p[3]) continue;
      const market = this.parseSymbol(sym)?.market ?? 'A';
      const isCN = market === 'A';
      out.push({
        symbol: sym,
        code: p[2] || sym,
        name: p[1] || sym,
        market,
        price: Number(p[3]) || 0,
        prevClose: Number(p[4]) || 0,
        open: Number(p[5]) || 0,
        high: Number(p[33]) || 0,
        low: Number(p[34]) || 0,
        change: Number(p[31]) || 0,
        changePct: Number(p[32]) || 0,
        volume: Number(p[36]) || 0,
        amount: isCN ? (Number(p[37]) || 0) * 10000 : Number(p[37]) || 0,
        turnoverRate: Number(p[38]) || 0,
        pe: Number(p[39]) || 0,
        pb: isCN ? Number(p[46]) || 0 : NaN,
        marketCap: Number(p[45]) ? Number(p[45]) * 100000000 : 0,
        amplitude: Number(p[43]) || 0,
        time: p[30] || '',
      });
    }
    return out;
  }

  /** 拉取日K线(腾讯,前复权) */
  async fetchTencentKline(symbol: string, period: 'day' | 'week' | 'month' = 'day', count = 120): Promise<KlineDTO[]> {
    const url = `https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=${symbol},${period},,,${count},qfq`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json: any = await res.json();
    const node = json?.data?.[symbol];
    const rows = node?.qfqday || node?.[period] || node?.day || [];
    return rows.map((r: string[]) => ({
      date: String(r[0]),
      open: Number(r[1]),
      close: Number(r[2]),
      high: Number(r[3]),
      low: Number(r[4]),
      volume: Number(r[5]) || 0,
    }));
  }

  /* ══════════════════════ 落库(采集) ══════════════════════ */

  /**
   * 采集实时快照并落库(quote_snapshots,追加式)
   * @param symbols - 缺省使用默认标的列表
   */
  async collectSnapshots(symbols: string[] = DEFAULT_SYMBOLS): Promise<CollectResult> {
    const start = Date.now();
    const quotes = await this.fetchTencentQuotes(symbols);
    let snapshots = 0;
    if (quotes.length) {
      await this.prisma.quoteSnapshot.createMany({
        data: quotes.map((q) => ({
          symbol: q.symbol,
          name: q.name,
          market: q.market,
          price: q.price,
          prev_close: q.prevClose,
          open: q.open,
          high: q.high,
          low: q.low,
          change: q.change,
          change_pct: q.changePct,
          volume: BigInt(Math.round(q.volume)),
          amount: q.amount,
          turnover_rate: q.turnoverRate,
          pe: q.pe,
          pb: Number.isNaN(q.pb) ? null : q.pb,
          market_cap: q.marketCap,
          trade_time: this.parseQuoteTime(q.time),
          source: 'tencent',
        })),
        skipDuplicates: true,
      });
      snapshots = quotes.length;
    }
    return { snapshots, klines: 0, elapsedMs: Date.now() - start };
  }

  /** 解析腾讯行情时间(YYYYMMDDHHMMSS / 2026/08/21 16:08:14 / ISO) → Date */
  private parseQuoteTime(t: string): Date | null {
    if (!t) return null;
    const m1 = t.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/);
    if (m1) return new Date(+m1[1], +m1[2] - 1, +m1[3], +m1[4], +m1[5], +m1[6]);
    const m2 = t.match(/^(\d{4})[/-](\d{2})[/-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
    if (m2) return new Date(+m2[1], +m2[2] - 1, +m2[3], +m2[4], +m2[5], +m2[6]);
    const d = new Date(t);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  /**
   * 采集日K线并落库(quote_klines,按 symbol+trade_date 去重)
   */
  async collectDailyKlines(symbols: string[] = DEFAULT_SYMBOLS): Promise<CollectResult> {
    const start = Date.now();
    let klines = 0;
    for (const sym of symbols) {
      try {
        const kline = await this.fetchTencentKline(sym, 'day', 250);
        if (!kline.length) continue;
        for (const k of kline) {
          const tradeDate = new Date(`${k.date}T00:00:00Z`);
          await this.prisma.quoteKline.upsert({
            where: { symbol_trade_date: { symbol: sym, trade_date: tradeDate } },
            create: {
              symbol: sym,
              trade_date: tradeDate,
              open: k.open,
              close: k.close,
              high: k.high,
              low: k.low,
              volume: BigInt(Math.round(k.volume)),
            },
            update: { open: k.open, close: k.close, high: k.high, low: k.low, volume: BigInt(Math.round(k.volume)) },
          });
        }
        klines += kline.length;
      } catch (e: any) {
        this.logger.warn(`日K采集失败 ${sym}: ${e?.message}`);
      }
    }
    return { snapshots: 0, klines, elapsedMs: Date.now() - start };
  }

  /** 全量采集(快照 + 日K),同步执行 */
  async runCollectAll(symbols: string[] = DEFAULT_SYMBOLS): Promise<CollectResult> {
    if (this.collecting) return { snapshots: 0, klines: 0, elapsedMs: 0 };
    this.collecting = true;
    try {
      const snap = await this.collectSnapshots(symbols);
      const kline = await this.collectDailyKlines(symbols);
      return { snapshots: snap.snapshots, klines: kline.klines, elapsedMs: snap.elapsedMs + kline.elapsedMs };
    } finally {
      this.collecting = false;
    }
  }

  /**
   * 采集入口:Redis 可用时经 BullMQ 异步执行,否则同步执行并返回结果
   * (定时任务与手动触发均走此入口)
   */
  async collectAll(symbols: string[] = DEFAULT_SYMBOLS): Promise<CollectResult | { mode: string; jobId?: string }> {
    const r = await this.queueService.enqueue('quote-collect', { symbols });
    if (r.mode === 'async') return { mode: 'queued', jobId: r.jobId };
    return (r.result as CollectResult) ?? { snapshots: 0, klines: 0, elapsedMs: 0 };
  }

  /* ══════════════════════ 查询 ══════════════════════ */

  /** 从数据库查各标的最新快照(每 symbol 一条) */
  async getLatestSnapshots(rawSymbols: string[]): Promise<QuoteDTO[]> {
    const symbols = rawSymbols
      .map((s) => this.normalizeSymbol(s))
      .filter((s): s is string => !!s);
    if (!symbols.length) return [];
    const out: QuoteDTO[] = [];
    for (const sym of symbols) {
      const row = await this.prisma.quoteSnapshot.findFirst({
        where: { symbol: sym },
        orderBy: { trade_time: 'desc' },
      });
      if (row) out.push(this.rowToDto(row));
    }
    return out;
  }

  /** 数据库行 → DTO(BigInt volume 转 Number,避免 JSON 序列化问题) */
  private rowToDto(row: any): QuoteDTO {
    return {
      symbol: row.symbol,
      code: row.symbol.replace(/^(sh|sz|bj|hk|us)/, '').toUpperCase(),
      name: row.name ?? row.symbol,
      market: (row.market ?? 'A') as 'A',
      price: row.price ?? 0,
      prevClose: row.prev_close ?? 0,
      open: row.open ?? 0,
      high: row.high ?? 0,
      low: row.low ?? 0,
      change: row.change ?? 0,
      changePct: row.change_pct ?? 0,
      volume: Number(row.volume ?? 0),
      amount: row.amount ?? 0,
      turnoverRate: row.turnover_rate ?? 0,
      pe: row.pe ?? 0,
      pb: row.pb ?? 0,
      marketCap: row.market_cap ?? 0,
      amplitude: 0,
      time: row.trade_time?.toISOString() ?? '',
    };
  }

  /** 查询日K:DB 优先,无数据时实时拉取并回填 */
  async getKline(symbol: string, days = 120): Promise<KlineDTO[]> {
    const sym = this.normalizeSymbol(symbol);
    if (!sym) return [];
    const from = new Date();
    from.setDate(from.getDate() - days);
    const rows = await this.prisma.quoteKline.findMany({
      where: { symbol: sym, trade_date: { gte: from } },
      orderBy: { trade_date: 'asc' },
    });
    if (rows.length >= Math.min(days, 60)) {
      return rows.map((r) => ({
        date: r.trade_date.toISOString().slice(0, 10),
        open: r.open ?? 0,
        close: r.close ?? 0,
        high: r.high ?? 0,
        low: r.low ?? 0,
        volume: Number(r.volume ?? 0),
      }));
    }
    // 兜底:实时拉取并回填
    const kline = await this.fetchTencentKline(sym, 'day', days);
    if (kline.length) {
      await this.collectDailyKlines([sym]).catch(() => undefined);
    }
    return kline;
  }

  /** 查询某标的历史快照(盘中轮询序列,用于走势) */
  async getSnapshotHistory(symbol: string, hours = 24): Promise<any[]> {
    const sym = this.normalizeSymbol(symbol);
    if (!sym) return [];
    const from = new Date(Date.now() - hours * 3600_000);
    const rows = await this.prisma.quoteSnapshot.findMany({
      where: { symbol: sym, trade_time: { gte: from } },
      orderBy: { trade_time: 'asc' },
      take: 2000,
    });
    return rows.map((r) => ({
      time: r.trade_time,
      price: r.price,
      change_pct: r.change_pct,
      volume: Number(r.volume ?? 0),
    }));
  }

  /* ══════════════════════ 技术指标 ══════════════════════ */

  /** 计算某标的的完整指标序列(MA/RSI/MACD/BOLL),基于 DB 日K */
  async getIndicators(symbol: string, days = 120) {
    const kline = await this.getKline(symbol, days);
    if (!kline.length) return { symbol: symbol, points: [], latest: null };
    const dates = kline.map((k) => k.date);
    const closes = kline.map((k) => k.close);
    const { computeIndicators } = await import('../../utils/indicators.js');
    const points = computeIndicators(dates, closes);
    const last = points[points.length - 1];
    // 最新指标摘要
    const latest = {
      price: closes[closes.length - 1],
      ma5: last.ma5, ma10: last.ma10, ma20: last.ma20,
      rsi6: last.rsi6, rsi12: last.rsi12,
      dif: last.dif, dea: last.dea, macd: last.macd,
      boll_up: last.boll_up, boll_mid: last.boll_mid, boll_low: last.boll_low,
      // 简单信号:MACD 金叉/死叉、RSI 超买超卖
      signals: [
        ...(last.dif !== null && last.dea !== null && points.length >= 2 && points[points.length - 2].dif !== null && points[points.length - 2].dea !== null
          ? ((last.dif as number) > (last.dea as number) && (points[points.length - 2].dif as number) <= (points[points.length - 2].dea as number) ? ['MACD金叉'] : [])
            .concat((last.dif as number) < (last.dea as number) && (points[points.length - 2].dif as number) >= (points[points.length - 2].dea as number) ? ['MACD死叉'] : [])
          : []),
        ...(last.rsi6 !== null && (last.rsi6 as number) > 80 ? ['RSI超买'] : []),
        ...(last.rsi6 !== null && (last.rsi6 as number) < 20 ? ['RSI超卖'] : []),
        ...(last.boll_up !== null && closes[closes.length - 1] > (last.boll_up as number) ? ['突破上轨'] : []),
        ...(last.boll_low !== null && closes[closes.length - 1] < (last.boll_low as number) ? ['跌破下轨'] : []),
      ],
    };
    return { symbol, points, latest };
  }

  /* ══════════════════════ 异动检测 ══════════════════════ */

  /**
   * 异动检测:基于实时快照 + 日K历史
   * - 放量:当前量 > 5 日均量 × 2
   * - 跳空:开盘相对昨收偏离 > 3%
   * - 快速拉升/杀跌:最新价相对前 30 分钟偏离 > 2%
   * 返回满足条件的标的列表
   */
  async detectAnomalies(symbols: string[] = DEFAULT_SYMBOLS): Promise<any[]> {
    const quotes = await this.fetchTencentQuotes(symbols);
    const results: any[] = [];
    for (const q of quotes) {
      const signals: string[] = [];
      let detail = '';

      // 1. 跳空(开盘 vs 昨收)
      if (q.prevClose > 0) {
        const gap = ((q.open - q.prevClose) / q.prevClose) * 100;
        if (Math.abs(gap) > 3) {
          signals.push(gap > 0 ? '跳空高开' : '跳空低开');
          detail += `开盘偏离 ${gap.toFixed(2)}%;`;
        }
      }

      // 2. 快速拉升/杀跌(现价 vs 今开)
      if (q.open > 0) {
        const move = ((q.price - q.open) / q.open) * 100;
        if (move > 2) { signals.push('盘中拉升'); detail += `较开盘 +${move.toFixed(2)}%;`; }
        if (move < -2) { signals.push('盘中杀跌'); detail += `较开盘 ${move.toFixed(2)}%;`; }
      }

      // 3. 放量(当前量 vs 5 日均量,取自 DB 日K)
      try {
        const kline = await this.getKline(q.symbol, 10);
        const vols = kline.slice(-5).map((k) => k.volume).filter((v) => v > 0);
        const avgVol = vols.length ? vols.reduce((a, b) => a + b, 0) / vols.length : 0;
        if (avgVol > 0 && q.volume > avgVol * 2) {
          signals.push('显著放量');
          detail += `量比 ${(q.volume / avgVol).toFixed(2)};`;
        }
      } catch { /* 忽略 */ }

      if (signals.length) {
        results.push({
          symbol: q.symbol,
          name: q.name,
          market: q.market,
          price: q.price,
          change_pct: q.changePct,
          volume: q.volume,
          signals,
          detail: detail.slice(0, -1),
          time: q.time,
        });
      }
    }
    return results;
  }

  /** 定时异动扫描(由动态 interval 驱动),发现异动推送 WebSocket */
  async cronAnomalyScan() {
    try {
      const anomalies = await this.detectAnomalies();
      if (anomalies.length) {
        this.gateway.broadcastAnomalies(anomalies);
        this.logger.log(`[定时] 异动扫描: 发现 ${anomalies.length} 个异动标的`);
      }
    } catch (e: any) {
      this.logger.error(`[定时] 异动扫描失败: ${e?.message}`);
    }
  }

  /** 定时快照采集(由动态 interval 驱动) */
  async cronCollectSnapshots() {
    try {
      const r = await this.collectSnapshots();
      this.logger.log(`[定时] 快照采集完成: ${r.snapshots} 条, ${r.elapsedMs}ms`);
    } catch (e: any) {
      this.logger.error(`[定时] 快照采集失败: ${e?.message}`);
    }
  }

  /** 定时日K采集(由动态 interval 驱动,每日配置时刻执行一次) */
  async cronCollectKlines() {
    try {
      const r = await this.collectDailyKlines();
      this.logger.log(`[定时] 日K采集完成: ${r.klines} 条, ${r.elapsedMs}ms`);
    } catch (e: any) {
      this.logger.error(`[定时] 日K采集失败: ${e?.message}`);
    }
  }

  /* ══════════════════════ 数据保留 ══════════════════════ */

  /** 清理 N 天前的快照数据(默认 90 天),返回删除条数 */
  async cleanupSnapshots(days = 90): Promise<{ deleted: number }> {
    const before = new Date(Date.now() - days * 86400_000);
    const r = await this.prisma.quoteSnapshot.deleteMany({ where: { trade_time: { lt: before } } });
    return { deleted: r.count };
  }

  /** 定时清理(由动态 interval 驱动,默认每日) */
  async cronCleanupSnapshots() {
    try {
      const r = await this.cleanupSnapshots(90);
      if (r.deleted > 0) this.logger.log(`[定时] 快照清理: 删除 ${r.deleted} 条`);
    } catch (e: any) {
      this.logger.error(`[定时] 快照清理失败: ${e?.message}`);
    }
  }

  /* ══════════════════════ Tushare Pro 代理 ══════════════════════ */

  /**
   * 读取 Tushare 配置(运行时从 system_configs.extra 读取,兜底环境变量)
   */
  async getTushareConfig(): Promise<{ configured: boolean; enabled: boolean; tokenMasked?: string }> {
    const row = await this.prisma.systemConfig.findUnique({ where: { id: 'default' } });
    const extra = (row?.extra as any) ?? {};
    const token = (extra.tushare_token as string) || process.env.TUSHARE_TOKEN || '';
    const masked = token ? `${token.slice(0, 4)}****${token.slice(-4)}` : '';
    return {
      configured: !!token,
      enabled: extra.tushare_enabled !== false,
      tokenMasked: masked,
    };
  }

  /**
   * 保存 Tushare 配置(token + 启停),落库到 system_configs.extra(合并写入,不影响其他配置)
   */
  async saveTushareConfig(dto: { token?: string; enabled?: boolean }): Promise<{ configured: boolean; enabled: boolean; tokenMasked?: string }> {
    const row = await this.prisma.systemConfig.findUnique({ where: { id: 'default' } });
    const extra: Record<string, unknown> = { ...((row?.extra as any) ?? {}) };
    if (dto.token !== undefined) extra.tushare_token = dto.token.trim();
    if (dto.enabled !== undefined) extra.tushare_enabled = dto.enabled;
    await this.prisma.systemConfig.upsert({
      where: { id: 'default' },
      create: { id: 'default', extra: extra as object },
      update: { extra: extra as object },
    });
    return this.getTushareConfig();
  }

  /**
   * 调用 Tushare Pro 接口(服务端代理,Token 不暴露到浏览器)
   * @param apiName - Tushare 接口名,如 'realtime_quote' / 'daily' / 'moneyflow'
   * @param params  - 接口参数
   * @returns Tushare 返回的 items 数组(已解包 data.items)
   */
  async callTushare(apiName: string, params: Record<string, any> = {}): Promise<any[]> {
    const cfg = await this.getTushareConfig();
    if (!cfg.configured) {
      throw new BadRequestException('Tushare token 未配置,请在「实时行情 → Tushare 设置」中填入你的 token');
    }
    if (!cfg.enabled) {
      throw new BadRequestException('Tushare 数据源已停用,请在设置中启用');
    }
    const token = (await this.prisma.systemConfig.findUnique({ where: { id: 'default' } }))?.extra as any;
    const realToken = (token?.tushare_token as string) || process.env.TUSHARE_TOKEN || '';
    if (!realToken) throw new BadRequestException('Tushare token 未配置');

    const resp = await fetch('https://api.tushare.pro', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_name: apiName, token: realToken, params: params ?? {}, fields: '' }),
    });
    if (!resp.ok) {
      throw new BadRequestException(`Tushare 网关错误: HTTP ${resp.status}`);
    }
    const json: any = await resp.json();
    if (json.code !== 0) {
      throw new BadRequestException(`Tushare 返回错误: ${json.msg || json.message || JSON.stringify(json)}`);
    }
    return json.data?.items ?? json.data ?? [];
  }
}
