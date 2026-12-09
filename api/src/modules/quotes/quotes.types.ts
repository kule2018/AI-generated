/**
 * 行情模块共享类型定义
 */

/** 行情快照 DTO(与前端 quotes.ts 的 Quote 结构一致) */
export interface QuoteDTO {
  symbol: string;      // 规范代码:sh600519 / hk00700 / usAAPL
  code: string;
  name: string;
  market: 'A' | 'HK' | 'US';
  price: number;
  prevClose: number;
  open: number;
  high: number;
  low: number;
  change: number;
  changePct: number;
  volume: number;      // A股:手;港/美:股
  amount: number;      // A/港:元;美:美元
  turnoverRate: number;
  pe: number;
  pb: number;
  marketCap: number;   // 元
  amplitude: number;
  time: string;        // 行情时间
}

/** 日K线元素 */
export interface KlineDTO {
  date: string;   // YYYY-MM-DD
  open: number;
  close: number;
  high: number;
  low: number;
  volume: number;
}

/** 采集结果 */
export interface CollectResult {
  snapshots: number;
  klines: number;
  elapsedMs: number;
}
