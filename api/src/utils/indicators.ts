/**
 * 技术指标计算工具(零依赖)
 * 输入:收盘价序列(按时间升序)或 KlineDTO 数组
 * 输出:与输入等长的数组,前导期数据为 null
 */

export interface IndicatorPoint {
  date: string;
  ma5?: number | null;
  ma10?: number | null;
  ma20?: number | null;
  rsi6?: number | null;
  rsi12?: number | null;
  macd?: number | null;
  dif?: number | null;
  dea?: number | null;
  boll_mid?: number | null;
  boll_up?: number | null;
  boll_low?: number | null;
}

/** 简单移动平均 */
export function sma(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = [];
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    out.push(i >= period - 1 ? Number((sum / period).toFixed(3)) : null);
  }
  return out;
}

/** 指数移动平均 */
export function ema(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = [];
  const k = 2 / (period + 1);
  let prev: number | null = null;
  for (let i = 0; i < values.length; i++) {
    if (prev === null) {
      // 首期用简单均值起步
      if (i < period - 1) {
        out.push(null);
        continue;
      }
      const slice = values.slice(0, i + 1);
      prev = slice.reduce((a, b) => a + b, 0) / slice.length;
    } else {
      prev = values[i] * k + prev * (1 - k);
    }
    out.push(Number(prev.toFixed(3)));
  }
  return out;
}

/** RSI(Wilder 平滑) */
export function rsi(values: number[], period = 14): (number | null)[] {
  const out: (number | null)[] = [];
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 0; i < values.length; i++) {
    if (i === 0) {
      out.push(null);
      continue;
    }
    const diff = values[i] - values[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    if (i < period) {
      avgGain += gain;
      avgLoss += loss;
      out.push(null);
      continue;
    }
    if (i === period) {
      avgGain /= period;
      avgLoss /= period;
    } else {
      avgGain = (avgGain * (period - 1) + gain) / period;
      avgLoss = (avgLoss * (period - 1) + loss) / period;
    }
    const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
    out.push(Number((100 - 100 / (1 + rs)).toFixed(3)));
  }
  return out;
}

/** MACD(12/26/9) */
export function macd(values: number[]): { dif: (number | null)[]; dea: (number | null)[]; macd: (number | null)[] } {
  const ema12 = ema(values, 12);
  const ema26 = ema(values, 26);
  const dif: (number | null)[] = ema12.map((v, i) =>
    v !== null && ema26[i] !== null ? Number((v - (ema26[i] as number)).toFixed(3)) : null,
  );
  // DEA = DIF 的 9 日 EMA
  const difValid = dif.map((v) => (v === null ? NaN : v));
  const deaRaw = ema(difValid.map((v) => (Number.isNaN(v as number) ? 0 : (v as number))), 9);
  const dea: (number | null)[] = dif.map((v, i) => (v === null ? null : deaRaw[i]));
  const macdArr: (number | null)[] = dif.map((v, i) =>
    v !== null && dea[i] !== null ? Number(((v as number) - (dea[i] as number)).toFixed(3)) : null,
  );
  return { dif, dea, macd: macdArr };
}

/** BOLL(20,2) */
export function boll(values: number[], period = 20, k = 2): { mid: (number | null)[]; up: (number | null)[]; low: (number | null)[] } {
  const mid = sma(values, period);
  const up: (number | null)[] = [];
  const low: (number | null)[] = [];
  for (let i = 0; i < values.length; i++) {
    if (mid[i] === null) {
      up.push(null);
      low.push(null);
      continue;
    }
    const slice = values.slice(Math.max(0, i - period + 1), i + 1);
    const m = slice.reduce((a, b) => a + b, 0) / slice.length;
    const sd = Math.sqrt(slice.reduce((a, b) => a + (b - m) ** 2, 0) / slice.length);
    up.push(Number((m + k * sd).toFixed(3)));
    low.push(Number((m - k * sd).toFixed(3)));
  }
  return { mid, up, low };
}

/**
 * 计算完整指标序列
 * @param dates 日期数组
 * @param closes 收盘价数组
 */
export function computeIndicators(dates: string[], closes: number[]): IndicatorPoint[] {
  const ma5 = sma(closes, 5);
  const ma10 = sma(closes, 10);
  const ma20 = sma(closes, 20);
  const rsi6 = rsi(closes, 6);
  const rsi12 = rsi(closes, 12);
  const { dif, dea, macd: macdArr } = macd(closes);
  const { mid, up, low } = boll(closes, 20, 2);

  return dates.map((date, i) => ({
    date,
    ma5: ma5[i],
    ma10: ma10[i],
    ma20: ma20[i],
    rsi6: rsi6[i],
    rsi12: rsi12[i],
    dif: dif[i],
    dea: dea[i],
    macd: macdArr[i],
    boll_mid: mid[i],
    boll_up: up[i],
    boll_low: low[i],
  }));
}

/**
 * 回测工具:MA 金叉/死叉策略
 * @param closes 收盘价
 * @param dates 日期
 * @param shortN 短期均线
 * @param longN 长期均线
 */
export function backtestMACross(
  dates: string[],
  closes: number[],
  shortN = 5,
  longN = 20,
): { trades: { date: string; side: 'buy' | 'sell'; price: number }[]; equity: number[]; stats: BacktestStats } {
  const short = sma(closes, shortN);
  const long = sma(closes, longN);
  const trades: { date: string; side: 'buy' | 'sell'; price: number }[] = [];
  const equity: number[] = [1]; // 初始净值 1
  let holding = false;
  let position = 0;
  let buyPrice = 0;
  let wins = 0;
  let losses = 0;

  for (let i = 1; i < closes.length; i++) {
    const s = short[i];
    const l = long[i];
    const ps = short[i - 1];
    const pl = long[i - 1];
    if (s === null || l === null || ps === null || pl === null) {
      equity.push(holding ? (position / buyPrice) : equity[equity.length - 1]);
      continue;
    }
    // 金叉买入
    if (!holding && ps <= pl && s > l) {
      holding = true;
      buyPrice = closes[i];
      position = closes[i];
      trades.push({ date: dates[i], side: 'buy', price: closes[i] });
    } else if (holding && ps >= pl && s < l) {
      // 死叉卖出
      holding = false;
      const ret = closes[i] / buyPrice;
      if (ret > 1) wins++; else losses++;
      trades.push({ date: dates[i], side: 'sell', price: closes[i] });
      position = 0;
    }
    if (holding && buyPrice > 0) {
      equity.push(Number((closes[i] / buyPrice).toFixed(4)));
    } else {
      equity.push(equity[equity.length - 1]);
    }
  }
  // 末态平仓
  if (holding && buyPrice > 0) {
    const last = closes[closes.length - 1];
    if (last / buyPrice > 1) wins++; else losses++;
    trades.push({ date: dates[dates.length - 1], side: 'sell', price: last });
  }

  return { trades, equity, stats: summarizeBacktest(dates, equity, trades.length, wins, losses) };
}

/**
 * 回测工具:动量突破策略
 * @param closes 收盘价
 * @param dates 日期
 * @param lookback 观察期(过去 N 日涨幅)
 * @param threshold 触发涨幅阈值(%)
 * @param holdDays 持有天数
 */
export function backtestMomentum(
  dates: string[],
  closes: number[],
  lookback = 10,
  threshold = 5,
  holdDays = 5,
): { trades: { date: string; side: 'buy' | 'sell'; price: number }[]; equity: number[]; stats: BacktestStats } {
  const trades: { date: string; side: 'buy' | 'sell'; price: number }[] = [];
  const equity: number[] = [1];
  let holding = false;
  let buyPrice = 0;
  let holdLeft = 0;
  let wins = 0;
  let losses = 0;
  let holdingIdx = -1;

  for (let i = 1; i < closes.length; i++) {
    if (holding) {
      holdLeft--;
      if (holdLeft <= 0) {
        holding = false;
        const ret = closes[i] / buyPrice;
        if (ret > 1) wins++; else losses++;
        trades.push({ date: dates[i], side: 'sell', price: closes[i] });
      }
    } else if (i > lookback) {
      const mom = ((closes[i - 1] / closes[i - 1 - lookback]) - 1) * 100;
      if (mom >= threshold) {
        holding = true;
        buyPrice = closes[i];
        holdLeft = holdDays;
        holdingIdx = i;
        trades.push({ date: dates[i], side: 'buy', price: closes[i] });
      }
    }
    if (holding && buyPrice > 0 && holdingIdx >= 0) {
      equity.push(Number((closes[i] / buyPrice).toFixed(4)));
    } else {
      equity.push(equity[equity.length - 1]);
    }
  }
  if (holding) {
    const last = closes[closes.length - 1];
    if (last / buyPrice > 1) wins++; else losses++;
    trades.push({ date: dates[dates.length - 1], side: 'sell', price: last });
  }
  return { trades, equity, stats: summarizeBacktest(dates, equity, trades.length, wins, losses) };
}

export interface BacktestStats {
  totalReturn: number;   // 总收益率 %
  annualReturn: number;  // 年化收益率 %
  maxDrawdown: number;   // 最大回撤 %
  winRate: number;       // 胜率 %
  trades: number;        // 交易次数(买+卖为一对,此处为买卖动作数)
  buyAndHoldReturn: number; // 买入持有对照 %
}

function summarizeBacktest(dates: string[], equity: number[], tradeActions: number, wins: number, losses: number): BacktestStats {
  const total = (equity[equity.length - 1] - 1) * 100;
  const days = Math.max(dates.length - 1, 1);
  const annual = ((equity[equity.length - 1]) ** (365 / days) - 1) * 100;
  // 最大回撤
  let peak = equity[0];
  let maxDd = 0;
  for (const v of equity) {
    if (v > peak) peak = v;
    const dd = (peak - v) / peak;
    if (dd > maxDd) maxDd = dd;
  }
  const buyHold = (equity[0] === 0 ? 0 : ((equity[equity.length - 1]) - 1) * 100);
  return {
    totalReturn: Number(total.toFixed(2)),
    annualReturn: Number.isFinite(annual) ? Number(annual.toFixed(2)) : 0,
    maxDrawdown: Number((maxDd * 100).toFixed(2)),
    winRate: wins + losses > 0 ? Number(((wins / (wins + losses)) * 100).toFixed(1)) : 0,
    trades: tradeActions,
    buyAndHoldReturn: Number(buyHold.toFixed(2)),
  };
}
