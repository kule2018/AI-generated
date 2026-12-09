/**
 * 实时行情 / 价格告警 / 技术指标 / 回测 API 封装(后端模块)
 * 对应后端:modules/quotes、modules/alerts、modules/backtest
 */

import { get, post, put, patch, del } from '@/utils/request';
import type { Quote, PriceAlert, QuoteKline } from '@/types';

/**
 * 实时快照(后端直拉腾讯,与前端直连同一数据源)
 * @param symbols - 逗号分隔代码,如 'sh600519,hk00700'
 */
export function getRealtimeQuotes(symbols: string) {
  return get<Quote[]>('/quotes/quote', { symbols });
}

/**
 * DB 最新快照(定时采集落库)
 */
export function getSnapshotQuotes(symbols: string) {
  return get<Quote[]>('/quotes/snapshot', { symbols });
}

/**
 * 日K线(DB 优先,缺失实时拉取)
 */
export function getQuoteKline(symbol: string, days = 120) {
  return get<QuoteKline[]>('/quotes/kline', { symbol, days });
}

/**
 * 技术指标(MA/RSI/MACD/BOLL)
 */
export function getQuoteIndicators(symbol: string, days = 120) {
  return get<{ symbol: string; points: any[]; latest: any }>('/quotes/indicators', { symbol, days });
}

/**
 * 异动检测(放量/跳空/拉升)
 */
export function getAnomalies(symbols?: string) {
  return get('/quotes/anomalies', symbols ? { symbols } : {});
}

/**
 * 快照历史(盘中轮询序列)
 */
export function getQuoteHistory(symbol: string, hours = 24) {
  return get('/quotes/history', { symbol, hours });
}

/**
 * 手动触发采集(快照 + 日K)
 */
export function triggerQuoteCollect(symbols?: string[]) {
  return post('/quotes/collect', { symbols });
}

/**
 * 清理历史快照(默认 90 天前)
 */
export function cleanupQuotes(days = 90) {
  return post('/quotes/cleanup', { days });
}

/**
 * 定时任务配置:读取
 */
export function getCronConfig() {
  return get<Record<string, unknown>>('/quotes/cron-config');
}

/**
 * 定时任务配置:保存并热重载
 */
export function saveCronConfig(data: Record<string, unknown>) {
  return post('/quotes/cron-config', data);
}

/* ── 价格告警 ── */

/** 告警列表 */
export function getAlerts() {
  return get<PriceAlert[]>('/alerts');
}

/** 创建告警 */
export function createAlert(data: {
  symbol: string;
  name?: string;
  alertType: 'price_up' | 'price_down' | 'pct_up' | 'pct_down';
  threshold: number;
  notifyChannel?: 'wecom' | 'email' | 'log';
  notifyTarget?: string;
}) {
  return post('/alerts', data);
}

/** 更新告警 */
export function updateAlert(id: string, data: Record<string, unknown>) {
  return put(`/alerts/${id}`, data);
}

/** 启用/停用告警 */
export function toggleAlert(id: string, enabled: boolean) {
  return patch(`/alerts/${id}/toggle`, { enabled });
}

/** 删除告警 */
export function deleteAlert(id: string) {
  return del(`/alerts/${id}`);
}

/** 手动触发一次告警扫描 */
export function checkAlerts() {
  return post('/alerts/check');
}

/** 通知设置:读取 */
export function getNotifyConfig() {
  return get('/alerts/notify-config');
}

/** 通知设置:保存 */
export function saveNotifyConfig(data: { wecom_webhook?: string; smtp?: Record<string, unknown> }) {
  return post('/alerts/notify-config', data);
}

/* ── 策略回测 ── */

export interface BacktestParams {
  symbol: string;
  strategy: 'ma_cross' | 'momentum';
  days?: number;
  shortN?: number;
  longN?: number;
  lookback?: number;
  threshold?: number;
  holdDays?: number;
}

export interface BacktestResult {
  symbol: string;
  strategy: string;
  params: Record<string, unknown>;
  stats: {
    totalReturn: number;
    annualReturn: number;
    maxDrawdown: number;
    winRate: number;
    trades: number;
    buyAndHoldReturn: number;
  };
  trades: { date: string; side: 'buy' | 'sell'; price: number }[];
  equity: number[];
  benchmark: number[];
}

/** 运行策略回测 */
export function runBacktest(data: BacktestParams) {
  return post<BacktestResult>('/backtest/run', data as unknown as Record<string, unknown>);
}

/* ── 健康检查 / 数据源可用性 ── */

/** 后端健康检查(公开接口,无需登录) */
export function pingHealth() {
  return get<{ healthy: boolean; checks: Record<string, boolean> }>('/system/health');
}

/* ── Tushare Pro(后端代理) ── */

/** Tushare 配置读取(是否配置 / 启用 / 脱敏 token) */
export function getTushareConfig() {
  return get<{ configured: boolean; enabled: boolean; tokenMasked?: string }>('/quotes/tushare-config');
}

/** Tushare 配置保存(token + 启用) */
export function saveTushareConfig(data: { token?: string; enabled?: boolean }) {
  return post<{ configured: boolean; enabled: boolean; tokenMasked?: string }>('/quotes/tushare-config', data);
}

/** Tushare 实时行情(realtime_quote) */
export function getTushareQuote(symbols: string) {
  const tsCodes = symbols
    .split(',')
    .map(toTushareCode)
    .filter(Boolean)
    .join(',');
  return post<any[]>('/quotes/tushare', { apiName: 'realtime_quote', params: { ts_code: tsCodes } });
}

/** Tushare 日线(daily) */
export function getTushareKline(symbol: string, days = 120) {
  const tsCode = toTushareCode(symbol);
  const end = new Date().toISOString().slice(0, 10);
  const start = new Date(Date.now() - days * 86400_000).toISOString().slice(0, 10);
  return post<any[]>('/quotes/tushare', {
    apiName: 'daily',
    params: { ts_code: tsCode, start_date: start, end_date: end },
  });
}

/** 规范代码 → Tushare ts_code(sh600519 → 600519.SH) */
export function toTushareCode(symbol: string): string {
  const m = String(symbol).match(/^(sh|sz|bj|hk|us)(.+)$/i);
  if (!m) return '';
  const pre = m[1].toLowerCase();
  const code = m[2].toUpperCase();
  const map: Record<string, string> = { sh: 'SH', sz: 'SZ', bj: 'BJ', hk: 'HK', us: 'US' };
  return `${code}.${map[pre] ?? pre.toUpperCase()}`;
}

/** Tushare ts_code → 规范代码(600519.SH → sh600519) */
export function fromTushareCode(tsCode: string): string {
  const m = String(tsCode).match(/^(.+)\.([A-Za-z]+)$/);
  if (!m) return tsCode;
  const code = m[1];
  const ex = m[2].toLowerCase();
  const map: Record<string, string> = { sh: 'sh', sz: 'sz', bj: 'bj', hk: 'hk', us: 'us' };
  return `${map[ex] ?? ex}${code}`;
}
