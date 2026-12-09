/**
 * 实时行情服务(前端直连免费数据源)
 *
 * ── 数据源路由(2026-08 实测可用)─────────────────────────────────────
 * | 用途     | 数据源                               | 方式          | 覆盖市场      |
 * |----------|--------------------------------------|---------------|---------------|
 * | 实时快照 | 腾讯 qt.gtimg.cn                    | fetch+GBK解码 | A股/港股/美股 |
 * | 实时快照 | 东财 push2delay.eastmoney.com       | JSONP         | A股/港股为主  |
 * | 日K线    | 腾讯 web.ifzq.gtimg.cn              | fetch(JSON)   | A股/港股/美股 |
 * | 股票搜索 | 腾讯 smartbox.gtimg.cn              | script 注入   | 全市场        |
 * | 预留     | Tushare Pro(需 token,需后端代理)   | HTTP POST     | 全市场        |
 * ───────────────────────────────────────────────────────────────────
 *
 * 代码规范:sh600519 / sz000001 / bj430047 / hk00700 / usAAPL
 * 涨跌口径:涨=红,跌=绿(中国市场惯例,展示层负责上色)
 */

/** 行情快照(统一结构,屏蔽不同数据源差异) */
export interface Quote {
  symbol: string;      // 规范代码,如 sh600519 / hk00700 / usAAPL
  code: string;        // 纯代码,如 600519 / 00700 / AAPL
  name: string;        // 证券名称
  market: 'A' | 'HK' | 'US'; // 市场
  price: number;       // 最新价
  prevClose: number;   // 昨收
  open: number;        // 今开
  high: number;        // 最高
  low: number;         // 最低
  change: number;      // 涨跌额
  changePct: number;   // 涨跌幅(%)
  volume: number;      // 成交量(手)
  amount: number;      // 成交额(元)
  turnoverRate: number;// 换手率(%)
  pe: number;          // 市盈率(TTM)
  pb: number;          // 市净率
  marketCap: number;   // 总市值(元)
  amplitude: number;   // 振幅(%)
  time: string;        // 行情时间(YYYYMMDDHHMMSS 或 ISO)
}

/** 日K线元素 */
export interface KlineItem {
  date: string;   // 交易日 YYYY-MM-DD
  open: number;
  close: number;
  high: number;
  low: number;
  volume: number; // 手
}

/** 搜索建议 */
export interface SearchItem {
  symbol: string; // 规范代码,可直接用于行情
  name: string;   // 证券名称
  market: 'A' | 'HK' | 'US';
}

/** 数据源标识 */
export type QuoteSource = 'tencent' | 'eastmoney' | 'tushare';

/* ══════════════════════════ 代码规范化 ══════════════════════════ */

/**
 * 把用户输入的各种写法规范化为标准代码
 * 支持:600519 / sh600519 / 600519.SH / 00700 / 700 / hk00700 / AAPL / usAAPL / aapl.oq
 */
export function normalizeSymbol(input: string): string | null {
  if (!input) return null;
  let s = input.trim().toLowerCase().replace(/^\./, '');
  if (!s) return null;

  // 去掉常见后缀:.sh/.sz/.hk/.us/.oq/.n/.ss
  s = s.replace(/\.(sh|sz|bj|hk|us|oq|n|ss|shenzhen|shanghai|beijing)$/, '');

  // 已带市场前缀:sh/sz/bj/hk/us 开头
  const m = s.match(/^(sh|sz|bj|hk|us)(\d{5,6}|[a-z]{1,10})$/);
  if (m) {
    const market = m[1];
    const code = m[2].toUpperCase();
    // 美股代码转大写返回
    return `${market}${market === 'us' ? code : code}`;
  }

  // 纯数字:A股/港股
  if (/^\d{4,6}$/.test(s)) {
    if (s.length === 5) return `hk${s}`;                          // 5位数字 → 港股
    if (s.length === 6) {
      const head = s.charAt(0);
      if (head === '6' || head === '9' || head === '5') return `sh${s}`; // 沪市
      if (head === '0' || head === '3') return `sz${s}`;                 // 深市
      if (head === '4' || head === '8') return `bj${s}`;                 // 北交所
    }
    return null;
  }

  // 纯字母(含 .oq 等):美股
  if (/^[a-z]{1,10}$/.test(s)) return `us${s.toUpperCase()}`;

  return null;
}

/** 拆分规范代码 → { market, code } */
export function parseSymbol(symbol: string): { market: 'A' | 'HK' | 'US'; code: string } | null {
  const m = symbol.match(/^(sh|sz|bj|hk|us)(.+)$/);
  if (!m) return null;
  const prefix = m[1];
  const code = m[2].toUpperCase();
  if (prefix === 'hk') return { market: 'HK', code };
  if (prefix === 'us') return { market: 'US', code };
  return { market: 'A', code };
}

/* ══════════════════════════ 腾讯数据源 ══════════════════════════ */

/** fetch 并按 GBK 解码(腾讯行情接口返回 GBK 编码文本) */
async function fetchGBKText(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = await res.arrayBuffer();
  return new TextDecoder('gbk').decode(buf);
}

/**
 * 腾讯实时行情
 * 接口:https://qt.gtimg.cn/q=sh600519,usAAPL
 * 返回:v_sh600519="字段1~字段2~..."(GBK);字段索引见 parseTencentLine
 * 注意:字段口径因市场而异——
 *   A股: [36]量=手、[37]额=万元、[46]=PB
 *   港股: [36]量=股、[37]额=港元、[46]=公司英文名(非PB)
 *   美股: [36]量=股、[37]额=美元、[46]=公司英文名(非PB)
 */
export async function fetchTencentQuotes(symbols: string[]): Promise<Quote[]> {
  if (symbols.length === 0) return [];
  const url = `https://qt.gtimg.cn/q=${symbols.join(',')}`;
  const text = await fetchGBKText(url);

  const out: Quote[] = [];
  for (const sym of symbols) {
    // 逐条匹配 v_<symbol>="..."
    const match = text.match(new RegExp(`v_${sym}="([^"]*)"`));
    if (!match) continue;
    const p = match[1].split('~');
    // 字段足够(至少 39 段)且现价非空才解析
    if (p.length < 39 || !p[3]) continue;

    const market = parseSymbol(sym)?.market ?? 'A';
    // 量/额单位:港股美股为「股 / 港元·美元」,A股为「手 / 万元」
    const isCN = market === 'A';
    const volume = Number(p[36]) || 0;
    const amountRaw = Number(p[37]) || 0;

    const quote: Quote = {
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
      volume,
      amount: isCN ? amountRaw * 10000 : amountRaw, // A股万元→元;港/美原值(港元/美元)
      turnoverRate: Number(p[38]) || 0,    // %(港股/美股该字段可能缺失,显示 0)
      pe: Number(p[39]) || 0,              // TTM PE
      pb: isCN ? Number(p[46]) || 0 : NaN, // PB 仅 A股可靠
      marketCap: Number(p[45]) ? Number(p[45]) * 100000000 : 0, // 亿元 → 元
      amplitude: Number(p[43]) || 0,       // 振幅 %
      time: p[30] || '',
    };
    out.push(quote);
  }
  return out;
}

/**
 * 腾讯日K线(前复权)
 * 接口:https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=sh600519,day,,,120,qfq
 * 返回:data[sh600519].qfqday = [[date, open, close, high, low, volume], ...]
 */
export async function fetchTencentKline(
  symbol: string,
  period: 'day' | 'week' | 'month' = 'day',
  count = 120,
): Promise<KlineItem[]> {
  const url =
    `https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=${symbol},${period},,,${count},qfq`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  const node = json?.data?.[symbol];
  const rows = node?.qfqday || node?.[period] || node?.day || [];
  return rows.map((r: string[]) => ({
    date: r[0],
    open: Number(r[1]),
    close: Number(r[2]),
    high: Number(r[3]),
    low: Number(r[4]),
    volume: Number(r[5]) || 0,
  }));
}

/* ══════════════════════════ 东方财富数据源 ══════════════════════════ */

/** 规范代码 → 东财 secid(1=沪 0=深/北 116=港股 105=美股纳斯达克) */
export function toEastmoneySecid(symbol: string): string | null {
  const parsed = parseSymbol(symbol);
  if (!parsed) return null;
  const { market, code } = parsed;
  if (market === 'A') {
    const head = code.charAt(0);
    // 6/9/5 开头=沪市(1.),其余(0/3/4/8)=深/北(0.)
    return (head === '6' || head === '9' || head === '5') ? `1.${code}` : `0.${code}`;
  }
  if (market === 'HK') return `116.${code}`;
  if (market === 'US') return `105.${code}`; // 默认纳斯达克;纽交所股票请用腾讯源
  return null;
}

/** 通用 JSONP 请求(用于东财接口,绕开 CORS) */
function jsonpRequest(url: string, timeout = 8000): Promise<any> {
  return new Promise((resolve, reject) => {
    const cb = `jsonp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const script = document.createElement('script');
    let done = false;

    const cleanup = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      delete (window as any)[cb];
      script.remove();
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('行情请求超时'));
    }, timeout);

    (window as any)[cb] = (data: any) => {
      cleanup();
      resolve(data);
    };
    script.src = `${url}${url.includes('?') ? '&' : '?'}cb=${cb}`;
    script.onerror = () => {
      cleanup();
      reject(new Error('行情请求失败(网络异常)'));
    };
    document.head.appendChild(script);
  });
}

/**
 * 东财实时行情(JSONP)
 * 接口:https://push2delay.eastmoney.com/api/qt/stock/get?secid=1.600519&fields=f43,...&cb=x
 * 字段约定:价格类 f43/f44/f45/f46/f60/f169/f170 需 /100;f170 为涨跌幅(%)
 */
export async function fetchEastmoneyQuotes(symbols: string[]): Promise<Quote[]> {
  if (symbols.length === 0) return [];

  const FIELDS = 'f43,f44,f45,f46,f47,f48,f57,f58,f60,f168,f169,f170,f171,f116,f162,f167';
  const out: Quote[] = [];

  for (const sym of symbols) {
    const secid = toEastmoneySecid(sym);
    if (!secid) continue;
    try {
      const url =
        `https://push2delay.eastmoney.com/api/qt/stock/get?secid=${secid}` +
        `&fields=${FIELDS}&ut=fa5fd1943c7b386f172d6893dbfba10b&invt=2&fltt=1`;
      const json = await jsonpRequest(url);
      const d = json?.data;
      if (!d || !d.f58) continue;
      const parsed = parseSymbol(sym);
      out.push({
        symbol: sym,
        code: String(d.f57 ?? sym),
        name: String(d.f58),
        market: parsed?.market ?? 'A',
        price: (Number(d.f43) ?? 0) / 100,
        prevClose: (Number(d.f60) ?? 0) / 100,
        open: (Number(d.f46) ?? 0) / 100,
        high: (Number(d.f44) ?? 0) / 100,
        low: (Number(d.f45) ?? 0) / 100,
        change: (Number(d.f169) ?? 0) / 100,
        changePct: (Number(d.f170) ?? 0) / 100,
        volume: Number(d.f47) || 0,
        amount: Number(d.f48) || 0,
        turnoverRate: (Number(d.f168) ?? 0) / 100,
        pe: Number(d.f162) || 0,
        pb: Number(d.f167) || 0,
        marketCap: Number(d.f116) || 0,
        amplitude: (Number(d.f171) ?? 0) / 100,
        time: new Date().toISOString(),
      });
    } catch {
      // 单只失败不阻断整体
    }
  }
  return out;
}

/* ══════════════════════════ 统一入口 ══════════════════════════ */

/**
 * 统一行情入口:根据数据源拉取多只股票快照
 * - tencent:全部走腾讯
 * - eastmoney:A/港股走东财,美股自动回退腾讯(东财美股 secid 市场不确定)
 * - tushare:预留,抛错提示需后端代理
 */
export async function fetchQuotes(
  rawSymbols: string[],
  source: QuoteSource = 'tencent',
): Promise<Quote[]> {
  // 规范化并去重
  const symbols = [...new Set(
    rawSymbols.map((s) => normalizeSymbol(s)).filter((s): s is string => !!s),
  )];
  if (symbols.length === 0) return [];

  if (source === 'tushare') {
    return fetchTushareQuote(symbols);
  }

  if (source === 'eastmoney') {
    const us = symbols.filter((s) => parseSymbol(s)?.market === 'US');
    const nonUs = symbols.filter((s) => parseSymbol(s)?.market !== 'US');
    const [nonUsQuotes, usQuotes] = await Promise.all([
      fetchEastmoneyQuotes(nonUs),
      fetchTencentQuotes(us),
    ]);
    return [...nonUsQuotes, ...usQuotes];
  }

  return fetchTencentQuotes(symbols);
}

/* ══════════════════════════ 股票搜索 ══════════════════════════ */

/**
 * 腾讯股票搜索(smartbox)
 * 接口:https://smartbox.gtimg.cn/s3/?v=2&q=茅台&t=all
 * 返回:v_hint="sh~600519~\u8d35\u5dde\u8305\u53f0~gzmt~GP-A;..."(script 注入,utf-8,unicode 转义)
 * 注:接口无 CORS 头,需 script 标签注入后读全局变量 v_hint,再 JSON 解码 \uXXXX
 */
export function searchStocks(keyword: string, timeout = 6000): Promise<SearchItem[]> {
  return new Promise((resolve, reject) => {
    const k = keyword.trim();
    if (!k) return resolve([]);
    const script = document.createElement('script');
    let done = false;

    const cleanup = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      delete (window as any).v_hint;
      script.remove();
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('搜索超时'));
    }, timeout);

    // script onload 后 v_hint 全局变量已赋值
    script.onload = () => {
      try {
        const raw = (window as any).v_hint as string | undefined;
        cleanup();
        if (!raw) return resolve([]);
        // v_hint 的值是 JS 字符串字面量,浏览器注入时 \uXXXX 已被 JS 引擎解码为中文
        const inner = raw.replace(/^v_hint="|";?$/g, '');
        const decoded = JSON.parse(`"${inner}"`);
        const items: SearchItem[] = [];
        for (const part of String(decoded).split(';')) {
          const f = part.split('~');
          if (f.length < 3) continue;
          const marketPrefix = f[0];
          const code = f[1];
          if (!marketPrefix || !code) continue;
          // 搜索返回的美股代码形如 aapl.oq,取主体转 usAAPL
          let symbol: string | null = null;
          if (marketPrefix === 'us') {
            symbol = normalizeSymbol(code);
          } else {
            symbol = normalizeSymbol(`${marketPrefix}${code}`);
          }
          if (!symbol) continue;
          const market = parseSymbol(symbol)?.market ?? 'A';
          items.push({ symbol, name: f[2], market });
        }
        resolve(items);
      } catch (e) {
        reject(e);
      }
    };
    script.onerror = () => {
      cleanup();
      reject(new Error('搜索服务不可用'));
    };
    script.src = `https://smartbox.gtimg.cn/s3/?v=2&q=${encodeURIComponent(k)}&t=all`;
    document.head.appendChild(script);
  });
}

/* ══════════════════════════ Tushare Pro(预留) ══════════════════════════ */

/**
 * Tushare Pro 适配层(预留)
 *
 * 接入方式:
 * 1. 注册 https://tushare.pro 获取 token(积分制,免费额度有限)
 * 2. 前端直连不可行:token 会暴露在浏览器,且 tushare.pro 接口有 CORS 限制
 * 3. 正确做法:在 NestJS 后端新增代理模块,服务端调用
 *    POST https://api.tushare.pro  { "api_name": "realtime_quote", "token": "...", "params": {...} }
 *    前端改为请求自己的 /api/quotes/tushare 接口
 * 4. 详细接入指引见 docs/quotes-api.md
 */
export async function fetchTushareQuote(_symbols: string[]): Promise<Quote[]> {
  throw new Error(
    'Tushare Pro 需后端代理接入:前端直连会暴露 token 且受 CORS 限制。' +
    '请在 NestJS 新增行情代理模块(参考 docs/quotes-api.md),' +
    '或先使用内置的腾讯/东方财富免费数据源。',
  );
}

/* ══════════════════════════ 展示格式化工具 ══════════════════════════ */

/** 成交量 → 万/亿(A股单位「手」,港股/美股单位「股」) */
export function fmtVolume(v: number, market: 'A' | 'HK' | 'US' = 'A'): string {
  if (!v) return '-';
  const unit = market === 'A' ? '手' : '股';
  if (v >= 100000000) return `${(v / 100000000).toFixed(2)}亿${unit}`;
  if (v >= 10000) return `${(v / 10000).toFixed(2)}万${unit}`;
  return `${Math.round(v)}${unit}`;
}

/** 成交额 → 万/亿(美股显示美元,其余人民币) */
export function fmtAmount(a: number, market: 'A' | 'HK' | 'US' = 'A'): string {
  if (!a) return '-';
  const prefix = market === 'US' ? '$' : '';
  if (a >= 100000000) return `${prefix}${(a / 100000000).toFixed(2)}亿`;
  if (a >= 10000) return `${prefix}${(a / 10000).toFixed(2)}万`;
  return `${prefix}${a.toFixed(0)}`;
}

/** 市值(元)→ 亿/万亿 */
export function fmtCap(v: number): string {
  if (!v) return '-';
  if (v >= 1000000000000) return `${(v / 1000000000000).toFixed(2)}万亿`;
  if (v >= 100000000) return `${(v / 100000000).toFixed(2)}亿`;
  return `${(v / 10000).toFixed(2)}万`;
}

/** 数字保留两位,非法值显示 '-' */
export function fmtNum(v: number, digits = 2): string {
  if (v === undefined || v === null || isNaN(v)) return '-';
  return Number(v).toFixed(digits);
}

/** 行情时间戳 → 'MM-DD HH:mm:ss'(兼容 YYYYMMDDHHMMSS / 2026/08/21 16:08:14 / ISO) */
export function fmtQuoteTime(t: string): string {
  if (!t) return '-';
  const m = t.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/);
  if (m) return `${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6]}`;
  const s = t.match(/^(\d{4})[/-](\d{2})[/-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  if (s) return `${s[2]}-${s[3]} ${s[4]}:${s[5]}:${s[6]}`;
  return t;
}
