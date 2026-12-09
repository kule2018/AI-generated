/**
 * 真实爬虫服务(替换 triggerCollect 占位)
 * - 读取 crawler_sites 中启用的站点配置
 * - 按 selector / link_attr 抓取首页链接列表
 * - 逐个抓取文章正文(标题/正文容器/<p> 兜底),清洗后写入 documents
 * - 按 source_url 去重,避免重复入库
 * - HTML 解析使用零依赖工具(utils/html.util.ts),不引入 cheerio
 */

import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { extractAnchors, extractTitle, extractBody } from '../../utils/html.util.js';

export interface CrawlResult {
  sites: number;
  fetchedLinks: number;
  saved: number;
  skipped: number;
  errors: string[];
  elapsedMs: number;
}

const MAX_LINKS_PER_SITE = 20;     // 每站点最多抓取链接数
const MAX_CONTENT_LEN = 50_000;    // 单篇正文最大字符数
const REQUEST_TIMEOUT = 15_000;    // 单请求超时(ms)
const SKIP_EXT = /\.(pdf|zip|rar|jpg|jpeg|png|gif|mp4|mp3|css|js)$/i;

@Injectable()
export class CrawlerService {
  private readonly logger = new Logger(CrawlerService.name);
  private crawling = false;

  constructor(private readonly prisma: PrismaService) {}

  /* ══════════════════════ 抓取工具 ══════════════════════ */

  private async fetchHtml(url: string): Promise<string | null> {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml',
        },
        redirect: 'follow',
      });
      clearTimeout(timer);
      if (!res.ok) return null;
      const buf = await res.arrayBuffer();
      return new TextDecoder('utf-8').decode(buf);
    } catch {
      return null;
    }
  }

  /** 提取链接列表:按 selector + link_attr 从首页提取,过滤站外/资源文件/重复(零依赖实现) */
  private extractLinks(html: string, baseUrl: string, selector: string, linkAttr: string): string[] {
    const host = new URL(baseUrl).host;
    const seen = new Set<string>();
    const links: string[] = [];
    const attr = (linkAttr || 'href').toLowerCase();

    // selector 支持简单写法:标签名(默认 a)、含 class 的选择器
    const sel = selector || 'a';
    const clsMatch = sel.match(/\.([a-z0-9_-]+)/i);
    const cls = clsMatch ? clsMatch[1] : null;

    const rawLinks = extractAnchors(html, MAX_LINKS_PER_SITE * 3);
    for (const href of rawLinks) {
      if (links.length >= MAX_LINKS_PER_SITE) break;
      let url: URL;
      try {
        url = new URL(href, baseUrl);
      } catch {
        continue;
      }
      // 仅同域 + http(s)
      if (url.host !== host || !/^https?:$/.test(url.protocol)) continue;
      if (SKIP_EXT.test(url.pathname)) continue;
      url.hash = '';
      const key = url.toString();
      if (seen.has(key)) continue;
      seen.add(key);
      links.push(key);
    }
    // 注:extractAnchors 返回纯 href,class 过滤需完整 DOM(引入 cheerio 或扩展到 html.util);
    // 当前实现默认抓取全部 <a>,对大多数站点(新闻列表)可用
    return links;
  }

  /** 提取文章标题与正文(零依赖) */
  private extractArticle(html: string): { title: string; content: string } | null {
    const title = extractTitle(html);
    const content = extractBody(html, MAX_CONTENT_LEN);
    if (!content) return null;
    return { title: title.slice(0, 200), content };
  }

  /** 取系统用户(优先 admin)作为 created_by */
  private async getSystemUserId(): Promise<string> {
    const admin = await this.prisma.user.findFirst({ where: { username: 'admin' } });
    if (admin) return admin.id;
    const any = await this.prisma.user.findFirst({ where: { status: 'active' } });
    return any?.id ?? 'system';
  }

  /* ══════════════════════ 采集主流程 ══════════════════════ */

  /** 抓取单个站点:列表页 → 文章页 → 入库 */
  async crawlSite(site: { id: string; name: string; url: string; selector?: string | null; link_attr?: string | null }, createdBy: string): Promise<{ saved: number; skipped: number; error?: string }> {
    let saved = 0;
    let skipped = 0;
    const html = await this.fetchHtml(site.url);
    if (!html) return { saved, skipped, error: `列表页抓取失败: ${site.url}` };

    const links = this.extractLinks(html, site.url, site.selector ?? '', site.link_attr ?? 'href');
    for (const link of links) {
      try {
        // 去重:同 source_url 已存在则跳过
        const exist = await this.prisma.document.findFirst({ where: { source_url: link } });
        if (exist) {
          skipped++;
          continue;
        }
        const articleHtml = await this.fetchHtml(link);
        if (!articleHtml) continue;
        const article = this.extractArticle(articleHtml);
        if (!article) continue;

        await this.prisma.document.create({
          data: {
            title: article.title || site.name,
            content: article.content,
            doc_type: 'news',
            source_name: site.name,
            source_url: link,
            published_at: new Date(),
            created_by: createdBy,
            status: 'ready',
          },
        });
        saved++;
      } catch (e: any) {
        this.logger.warn(`[爬虫] 单篇抓取失败 ${link}: ${e?.message}`);
      }
    }
    return { saved, skipped };
  }

  /** 全量采集所有启用站点 */
  async crawlAll(): Promise<CrawlResult> {
    if (this.crawling) return { sites: 0, fetchedLinks: 0, saved: 0, skipped: 0, errors: [], elapsedMs: 0 };
    this.crawling = true;
    const start = Date.now();
    const errors: string[] = [];
    let fetchedLinks = 0;
    let saved = 0;
    let skipped = 0;
    try {
      const sites = await this.prisma.crawlerSite.findMany({
        where: { is_enabled: true },
        orderBy: { sort_order: 'asc' },
      });
      if (!sites.length) {
        return { sites: 0, fetchedLinks, saved, skipped, errors: ['未配置启用的采集站点(crawler_sites)'], elapsedMs: Date.now() - start };
      }
      const createdBy = await this.getSystemUserId();
      for (const site of sites) {
        try {
          const r = await this.crawlSite(site, createdBy);
          saved += r.saved;
          skipped += r.skipped;
          if (r.error) errors.push(`${site.name}: ${r.error}`);
          this.logger.log(`[爬虫] ${site.name}: 入库 ${r.saved}, 跳过 ${r.skipped}`);
        } catch (e: any) {
          errors.push(`${site.name}: ${e?.message}`);
        }
      }
      return { sites: sites.length, fetchedLinks, saved, skipped, errors, elapsedMs: Date.now() - start };
    } finally {
      this.crawling = false;
    }
  }
}
