/**
 * 每日简报服务
 * 提供按日期查询、生成简报、聚合统计
 */

import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { QuotesService } from '../quotes/quotes.service.js';

@Injectable()
export class DailyBriefsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly quotesService: QuotesService,
  ) {}

  /**
   * 按日期查询每日简报
   * @param date - 日期（ISO 字符串，仅取日期部分）
   * @returns 简报记录或 null
   */
  async findByDate(date: string) {
    const targetDate = new Date(date);
    const startOfDay = new Date(targetDate.setHours(0, 0, 0, 0));
    const endOfDay = new Date(targetDate.setHours(23, 59, 59, 999));

    return this.prisma.dailyBrief.findFirst({
      where: {
        brief_date: {
          gte: startOfDay,
          lte: endOfDay,
        },
      },
    });
  }

  /**
   * 查询最近 N 份简报
   * @param limit - 返回数量
   * @returns 简报列表
   */
  async findRecent(limit = 7) {
    return this.prisma.dailyBrief.findMany({
      where: { status: 'ready' },
      orderBy: { brief_date: 'desc' },
      take: limit,
    });
  }

  /**
   * 生成每日简报（由定时任务或手动触发调用）
   * 算法思路：
   * 1. 取当天/昨日高价值文档作为要闻候选
   * 2. 取最近发布的深度研报
   * 3. 按来源/关键词聚合行业动态
   * 4. 计算市场情绪得分（基于文档情感分值均值）
   * 5. 写入 daily_briefs 表
   *
   * @param date - 简报日期
   * @param createdBy - 生成人
   * @returns 生成后的简报记录
   */
  async generate(date: string, createdBy: string) {
    const startTime = Date.now();
    const targetDate = new Date(date);
    const startOfDay = new Date(targetDate.setHours(0, 0, 0, 0));
    const endOfDay = new Date(targetDate.setHours(23, 59, 59, 999));

    // 1. 高价值文档（按热度排序取 TOP20）
    const hotDocuments = await this.prisma.document.findMany({
      where: {
        collected_at: { gte: startOfDay, lte: endOfDay },
        deleted_at: null,
      },
      orderBy: { heat_score: 'desc' },
      take: 20,
      select: {
        id: true,
        title: true,
        source_name: true,
        heat_score: true,
        sentiment_score: true,
      },
    });

    const topNews = hotDocuments.slice(0, 5).map((doc) => ({
      id: doc.id,
      title: doc.title,
      source: doc.source_name,
      heat: doc.heat_score,
    }));

    // 2. 最近发布的深度研报
    const recentReports = await this.prisma.report.findMany({
      where: {
        created_at: { gte: startOfDay, lte: endOfDay },
        report_type: 'deep',
        status: 'published',
      },
      orderBy: { created_at: 'desc' },
      take: 10,
      select: { id: true, title: true, ai_summary: true, importance: true },
    });

    const deepReports = recentReports.map((r) => ({
      id: r.id,
      title: r.title,
      summary: r.ai_summary,
      importance: r.importance,
    }));

    // 3. 行业动态汇总（按来源聚合数量）
    const industryNews = this.aggregateBySource(hotDocuments);

    // 4. 市场情绪得分（情感均值，缓解极端值影响）
    const sentimentValues = hotDocuments
      .map((d) => d.sentiment_score)
      .filter((s): s is number => s !== null && s !== undefined);
    const avgSentiment = sentimentValues.length
      ? sentimentValues.reduce((a, b) => a + b, 0) / sentimentValues.length
      : 0;
    const marketSentiment = {
      score: Number(avgSentiment.toFixed(3)),
      level: avgSentiment > 0.2 ? '乐观' : avgSentiment < -0.2 ? '谨慎' : '中性',
      sample_count: sentimentValues.length,
      // 真实行情(尽力而为:接口不可用时不阻塞简报生成)
      quotes: await this.fetchMarketQuotes(),
    };

    // 5. 写入简报表
    const generateMs = Date.now() - startTime;
    const title = `每日情报简报 · ${targetDate.toISOString().slice(0, 10)}`;

    return this.prisma.dailyBrief.upsert({
      where: { brief_date: startOfDay },
      update: {
        title,
        top_news: topNews as unknown as object,
        deep_reports: deepReports as unknown as object,
        industry_news: industryNews as unknown as object,
        market_sentiment: marketSentiment as unknown as object,
        status: 'ready',
        generate_ms: generateMs,
        created_by: createdBy,
      },
      create: {
        brief_date: startOfDay,
        title,
        updated_at: new Date(),
        top_news: topNews as unknown as object,
        deep_reports: deepReports as unknown as object,
        industry_news: industryNews as unknown as object,
        market_sentiment: marketSentiment as unknown as object,
        tomorrow_focus: [] as unknown as object,
        status: 'ready',
        generate_ms: generateMs,
        created_by: createdBy,
      },
    });
  }

  /**
   * 按来源聚合文档数量与平均情感分
   * @param documents - 文档列表
   * @returns 聚合结果数组
   */
  private aggregateBySource(
    documents: { source_name: string | null; sentiment_score: number | null }[],
  ) {
    const map = new Map<string, { count: number; sentimentSum: number; sentimentCount: number }>();
    for (const doc of documents) {
      const source = doc.source_name ?? '未知来源';
      const entry = map.get(source) ?? { count: 0, sentimentSum: 0, sentimentCount: 0 };
      entry.count += 1;
      if (doc.sentiment_score !== null) {
        entry.sentimentSum += doc.sentiment_score;
        entry.sentimentCount += 1;
      }
      map.set(source, entry);
    }

    return Array.from(map.entries()).map(([source, v]) => ({
      source,
      count: v.count,
      avg_sentiment: v.sentimentCount
        ? Number((v.sentimentSum / v.sentimentCount).toFixed(3))
        : 0,
    }));
  }

  /**
   * 拉取市场行情摘要:三大指数 + 默认自选热门股(涨跌幅榜)
   * 失败时返回空结构,不阻塞简报生成
   */
  private async fetchMarketQuotes(): Promise<{ indices: any[]; hot_stocks: any[] }> {
    const indexSymbols = ['sh000001', 'sz399001', 'hkHSI', 'usIXIC'];
    const hotSymbols = ['sh600519', 'sz000001', 'sz300750', 'hk00700', 'usAAPL', 'usNVDA'];
    try {
      const quotes = await this.quotesService.fetchTencentQuotes([...indexSymbols, ...hotSymbols]);
      const indices = quotes
        .filter((q) => indexSymbols.includes(q.symbol))
        .map((q) => ({ symbol: q.symbol, name: q.name, price: q.price, change_pct: q.changePct }));
      const hot = quotes
        .filter((q) => hotSymbols.includes(q.symbol))
        .sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct))
        .slice(0, 5)
        .map((q) => ({ symbol: q.symbol, name: q.name, price: q.price, change_pct: q.changePct }));
      return { indices, hot_stocks: hot };
    } catch {
      return { indices: [], hot_stocks: [] };
    }
  }

  /**
   * 删除简报
   * @param id - 简报 ID
   */
  async remove(id: string) {
    const existing = await this.prisma.dailyBrief.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('简报不存在');
    }
    await this.prisma.dailyBrief.delete({ where: { id } });
    return { id };
  }
}
