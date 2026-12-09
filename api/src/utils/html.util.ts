/**
 * 轻量 HTML 解析工具(零依赖)
 * 用于爬虫提取链接 / 标题 / 正文,避免引入 cheerio 等 DOM 依赖
 * 覆盖静态 HTML 站点的常见场景;JS 渲染站点需扩展 Playwright
 */

/** 提取 <a> 链接列表(按出现顺序,去重) */
export function extractAnchors(html: string, max = 50): string[] {
  const links: string[] = [];
  const seen = new Set<string>();
  const re = /<a\s[^>]*href=["']([^"']+)["'][^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null && links.length < max) {
    const href = m[1]?.trim();
    if (!href || href.startsWith('#') || href.startsWith('javascript:') || href.startsWith('mailto:')) continue;
    if (seen.has(href)) continue;
    seen.add(href);
    links.push(href);
  }
  return links;
}

/** 提取标题:<h1> 优先,<title> 兜底,og:title 最后 */
export function extractTitle(html: string): string {
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  if (h1) {
    const t = stripTags(h1[1]).trim();
    if (t) return decodeEntities(t);
  }
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (title) {
    const t = stripTags(title[1]).trim();
    if (t) return decodeEntities(t);
  }
  const og = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
  if (og) return decodeEntities(og[1].trim());
  return '';
}

/** 提取正文:拼接所有 <p> 文本;不足时取 <article>/<main> 区域;仍不足取全文文本 */
export function extractBody(html: string, maxLen = 50_000): string {
  // 优先正文容器
  const container = html.match(/<(?:article|main)[^>]*>([\s\S]*?)<\/(?:article|main)>/i)?.[1] ?? html;

  // 收集 <p> 段落
  const paragraphs: string[] = [];
  const pRe = /<p[^>]*>([\s\S]*?)<\/p>/gi;
  let pm: RegExpExecArray | null;
  while ((pm = pRe.exec(container)) !== null) {
    const t = stripTags(pm[1]).trim();
    if (t) paragraphs.push(decodeEntities(t));
  }

  let text = paragraphs.join(' ');
  if (text.length < 80) {
    // 无 <p> 时取容器纯文本
    text = stripTags(container).replace(/\s+/g, ' ').trim();
  }
  return decodeEntities(text).slice(0, maxLen);
}

/** 去除 HTML 标签与脚本/样式块,压缩空白 */
export function stripTags(input: string): string {
  return input
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 解码常见 HTML 实体 */
export function decodeEntities(input: string): string {
  return input
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&#(\d+);/g, (_s, code: string) => String.fromCharCode(Number(code)));
}
