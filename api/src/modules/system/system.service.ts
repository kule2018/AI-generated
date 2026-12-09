/**
 * 系统服务
 * 封装系统配置、监控主题、爬虫站点、操作日志的 CRUD 与统计
 */

import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../common/prisma/prisma.service.js';

@Injectable()
export class SystemService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  /**
   * 获取系统配置（单例记录）
   * @returns 系统配置对象
   */
  async getConfig() {
    return this.prisma.systemConfig.findUniqueOrThrow({
      where: { id: 'default' },
    });
  }

  /**
   * 更新系统配置
   * @param data - 配置字段
   * @returns 更新后的配置
   */
  async updateConfig(data: Record<string, unknown>) {
    return this.prisma.systemConfig.update({
      where: { id: 'default' },
      data,
    });
  }

  /**
   * 查询监控主题列表
   * @returns 主题列表
   */
  async findMonitorTopics() {
    return this.prisma.monitorTopic.findMany({
      orderBy: { sort_order: 'asc' },
    });
  }

  /**
   * 创建监控主题
   * @param dto - 主题参数
   * @returns 创建的主题
   */
  async createMonitorTopic(dto: { name: string; keywords: string; isEnabled?: boolean; sortOrder?: number }) {
    return this.prisma.monitorTopic.create({
      data: {
        name: dto.name,
        keywords: dto.keywords,
        is_enabled: dto.isEnabled ?? true,
        sort_order: dto.sortOrder ?? 0,
        updated_at: new Date(),
      },
    });
  }

  /**
   * 更新监控主题
   * @param id - 主题 ID
   * @param dto - 更新字段
   * @returns 更新后的主题
   */
  async updateMonitorTopic(id: string, dto: Partial<{ name: string; keywords: string; isEnabled: boolean; sortOrder: number }>) {
    const existing = await this.prisma.monitorTopic.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('监控主题不存在');
    }
    return this.prisma.monitorTopic.update({
      where: { id },
      data: {
        name: dto.name,
        keywords: dto.keywords,
        is_enabled: dto.isEnabled,
        sort_order: dto.sortOrder,
      },
    });
  }

  /**
   * 删除监控主题
   * @param id - 主题 ID
   */
  async removeMonitorTopic(id: string) {
    const existing = await this.prisma.monitorTopic.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('监控主题不存在');
    }
    await this.prisma.monitorTopic.delete({ where: { id } });
    return { id };
  }

  /**
   * 查询爬虫站点列表
   * @returns 站点列表
   */
  async findCrawlerSites() {
    return this.prisma.crawlerSite.findMany({
      orderBy: { sort_order: 'asc' },
    });
  }

  /**
   * 创建爬虫站点
   * @param dto - 站点参数
   * @returns 创建的站点
   */
  async createCrawlerSite(dto: { name: string; url: string; category?: string; selector?: string; linkAttr?: string; isEnabled?: boolean; sortOrder?: number }) {
    return this.prisma.crawlerSite.create({
      data: {
        name: dto.name,
        url: dto.url,
        category: dto.category,
        selector: dto.selector,
        link_attr: dto.linkAttr ?? 'href',
        is_enabled: dto.isEnabled ?? true,
        sort_order: dto.sortOrder ?? 0,
        updated_at: new Date(),
      },
    });
  }

  /**
   * 更新爬虫站点
   * @param id - 站点 ID
   * @param dto - 更新字段
   * @returns 更新后的站点
   */
  async updateCrawlerSite(id: string, dto: Partial<{ name: string; url: string; category: string; selector: string; linkAttr: string; isEnabled: boolean; sortOrder: number }>) {
    const existing = await this.prisma.crawlerSite.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('爬虫站点不存在');
    }
    return this.prisma.crawlerSite.update({
      where: { id },
      data: {
        name: dto.name,
        url: dto.url,
        category: dto.category,
        selector: dto.selector,
        link_attr: dto.linkAttr,
        is_enabled: dto.isEnabled,
        sort_order: dto.sortOrder,
      },
    });
  }

  /**
   * 删除爬虫站点
   * @param id - 站点 ID
   */
  async removeCrawlerSite(id: string) {
    const existing = await this.prisma.crawlerSite.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('爬虫站点不存在');
    }
    await this.prisma.crawlerSite.delete({ where: { id } });
    return { id };
  }

  /**
   * 查询操作日志（分页）
   * @param page - 页码
   * @param limit - 每页条数
   * @param module - 模块过滤
   * @returns 分页结果
   */
  async findLogs(page = 1, limit = 20, module?: string) {
    const where: Record<string, unknown> = {};
    if (module) where.module = module;

    const [data, total] = await Promise.all([
      this.prisma.operationLog.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { created_at: 'desc' },
      }),
      this.prisma.operationLog.count({ where }),
    ]);

    return { data, total, page, limit };
  }

  /**
   * 获取系统运行概览统计
   * @returns 统计数据对象
   */
  async getStats() {
    const [documentCount, reportCount, briefCount, clusterCount, userCount] = await Promise.all([
      this.prisma.document.count(),
      this.prisma.report.count(),
      this.prisma.dailyBrief.count(),
      this.prisma.cluster.count(),
      this.prisma.user.count(),
    ]);

    // 昨日采集量
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    yesterday.setHours(0, 0, 0, 0);
    const yesterdayEnd = new Date(yesterday);
    yesterdayEnd.setHours(23, 59, 59, 999);
    const yesterdayDocs = await this.prisma.document.count({
      where: {
        collected_at: { gte: yesterday, lte: yesterdayEnd },
      },
    });

    return {
      documentCount,
      reportCount,
      briefCount,
      clusterCount,
      userCount,
      yesterdayDocs,
    };
  }

  /**
   * 系统健康探测（供顶栏实时状态使用，对所有登录用户开放）
   * 检测数据库与 Redis 连通性，并返回基础数据规模
   * @returns 健康状态对象
   */
  async getHealth() {
    const checks: Record<string, boolean> = {};
    let dbOk = true;
    let redisOk = true;

    // 数据库连通性
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      dbOk = false;
    }
    checks.database = dbOk;

    // Redis 连通性（无 Redis 或异常时降级为 false）
    try {
      const redisUrl = this.config.get<string>('REDIS_URL');
      if (!redisUrl) {
        redisOk = false;
      } else {
        const { default: Redis } = await import('ioredis');
        const client = new Redis(redisUrl, { lazyConnect: true, maxRetriesPerRequest: 1 });
        await client.connect();
        await client.ping();
        await client.quit();
      }
    } catch {
      redisOk = false;
    }
    checks.redis = redisOk;

    // 基础数据规模（DB 不可用时降级为 0）
    let counts = { documentCount: 0, reportCount: 0, briefCount: 0, clusterCount: 0 };
    if (dbOk) {
      const [documentCount, reportCount, briefCount, clusterCount] = await Promise.all([
        this.prisma.document.count(),
        this.prisma.report.count(),
        this.prisma.dailyBrief.count(),
        this.prisma.cluster.count(),
      ]);
      counts = { documentCount, reportCount, briefCount, clusterCount };
    }

    return {
      healthy: dbOk && redisOk,
      checks,
      counts,
      time: new Date().toISOString(),
    };
  }

  /**
   * 今日运行指标（用于工作台概览卡片）
   * @returns 今日采集 / 去重 / 聚类 / 研报数量
   */
  async getTodayStats() {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date();
    endOfDay.setHours(23, 59, 59, 999);

    const [todayCollected, todayDedup, todayCluster, todayReport] = await Promise.all([
      this.prisma.document.count({ where: { collected_at: { gte: startOfDay, lte: endOfDay }, deleted_at: null } }),
      this.prisma.document.count({ where: { collected_at: { gte: startOfDay, lte: endOfDay }, deleted_at: { not: null } } }),
      this.prisma.cluster.count({ where: { created_at: { gte: startOfDay, lte: endOfDay } } }),
      this.prisma.report.count({ where: { created_at: { gte: startOfDay, lte: endOfDay }, status: 'published' } }),
    ]);

    return { todayCollected, todayDedup, todayCluster, todayReport };
  }

  /**
   * 近 N 日采集与产出趋势（用于工作台趋势图）
   * @param days - 天数，默认 7
   * @returns 按日期升序排列的趋势数组
   */
  async getTrend(days = 7) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const buckets: {
      date: string;
      collected: number;
      dedup: number;
      cluster: number;
      report: number;
    }[] = [];

    for (let i = days - 1; i >= 0; i--) {
      const start = new Date(today);
      start.setDate(start.getDate() - i);
      const end = new Date(start);
      end.setHours(23, 59, 59, 999);
      buckets.push({
        date: start.toISOString().slice(0, 10),
        collected: 0,
        dedup: 0,
        cluster: 0,
        report: 0,
      });
    }

    const [collected, dedup, clusters, reports] = await Promise.all([
      this.prisma.document.findMany({
        where: { collected_at: { gte: new Date(buckets[0].date), lte: today }, deleted_at: null },
        select: { collected_at: true },
      }),
      this.prisma.document.findMany({
        where: { collected_at: { gte: new Date(buckets[0].date), lte: today }, deleted_at: { not: null } },
        select: { collected_at: true },
      }),
      this.prisma.cluster.findMany({
        where: { created_at: { gte: new Date(buckets[0].date), lte: today } },
        select: { created_at: true },
      }),
      this.prisma.report.findMany({
        where: { created_at: { gte: new Date(buckets[0].date), lte: today }, status: 'published' },
        select: { created_at: true },
      }),
    ]);

    const bucketByDate = (items: { collected_at?: Date; created_at?: Date }[], key: 'collected' | 'dedup' | 'cluster' | 'report') => {
      for (const item of items) {
        const ts = (item.collected_at ?? item.created_at) as Date;
        const d = ts.toISOString().slice(0, 10);
        const bucket = buckets.find((b) => b.date === d);
        if (bucket) bucket[key] += 1;
      }
    };

    bucketByDate(collected, 'collected');
    bucketByDate(dedup, 'dedup');
    bucketByDate(clusters, 'cluster');
    bucketByDate(reports, 'report');

    return buckets;
  }
}
