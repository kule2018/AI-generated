/**
 * Agents 服务
 * - 运行时聚合(基于 agent_tasks 表的真实状态,替换原硬编码模拟数据)
 * - 多 Agent 定义(agent_defs 表):CRUD、启停、模型绑定
 * - 采集触发:调用真实爬虫(CrawlerService)
 */

import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { CrawlerService } from '../crawler/crawler.service.js';

export interface RuntimeAgent {
  id: string;
  name: string;
  type: string;
  online: boolean;
  status: string;
  queue: number;
  processed: number;
  description?: string;
  model?: string;
  lastHeartbeat?: string;
}

/** Agent 定义元数据(名称/类型/描述,与 agent_defs 表结合) */
const AGENT_META: Record<string, Omit<RuntimeAgent, 'queue' | 'processed' | 'online' | 'status' | 'lastHeartbeat'>> = {
  collector: { id: 'collector', name: '采集 Agent', type: 'collect', description: '从配置的采集站点抓取情报源,并采集行情快照/日K' },
  dedup: { id: 'dedup', name: '去重 Agent', type: 'process', description: '基于指纹与语义相似度对文档去重' },
  cluster: { id: 'cluster', name: '聚类 Agent', type: 'process', description: '对文档做主题聚类与热度聚合' },
  report: { id: 'report', name: '研报生成 Agent', type: 'generate', description: '生成深度研报与每日简报(LLM)' },
  review: { id: 'review', name: '审核 Agent', type: 'review', description: '对生成内容进行合规与质量审核' },
  dispatch: { id: 'dispatch', name: '分发 Agent', type: 'dispatch', description: '推送结果到渠道(邮件/企微/Webhook)' },
};

@Injectable()
export class AgentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crawlerService: CrawlerService,
  ) {}

  /** 运行时 Agent 聚合状态(基于 agent_tasks 真实统计,替代原硬编码模拟) */
  async getStatus() {
    // 按 task_type × status 分组统计
    const grouped = await this.prisma.agentTask.groupBy({
      by: ['task_type', 'status'],
      _count: { _all: true },
    });
    const typeCounts = new Map<string, Record<string, number>>();
    for (const g of grouped) {
      const key = String(g.task_type);
      const entry = typeCounts.get(key) ?? {};
      entry[g.status] = g._count._all;
      typeCounts.set(key, entry);
    }
    // 各类型最近一次任务的更新时间(作为心跳)
    const recent = await this.prisma.agentTask.groupBy({
      by: ['task_type'],
      _max: { updated_at: true },
    });
    const lastRun = new Map(recent.map((r) => [String(r.task_type), r._max.updated_at]));

    // agent_defs 中自定义 Agent 补充进运行时列表
    const defs = await this.prisma.agentDef.findMany({ select: { key: true, name: true, type: true, description: true } });
    const defMeta = new Map(defs.map((d) => [d.key, d]));
    const allKeys = new Set([...Object.keys(AGENT_META), ...defMeta.keys()]);

    const agents: RuntimeAgent[] = [];
    for (const key of allKeys) {
      const meta = AGENT_META[key] ?? {
        id: key,
        name: defMeta.get(key)?.name ?? key,
        type: defMeta.get(key)?.type ?? 'custom',
        description: defMeta.get(key)?.description,
      };
      const counts = typeCounts.get(key) ?? {};
      const total = Object.values(counts).reduce((a, b) => a + b, 0);
      const heartbeat = lastRun.get(key);
      agents.push({
        ...meta,
        queue: counts.queued ?? 0,
        processed: counts.completed ?? 0,
        online: total > 0 && !(counts.failed && total === counts.failed),
        status: counts.running ? 'running' : total ? (counts.failed && counts.failed === total ? 'failed' : 'idle') : 'idle',
        lastHeartbeat: heartbeat?.toISOString(),
      });
    }

    // 全局统计
    const all = await this.prisma.agentTask.groupBy({ by: ['status'], _count: { _all: true } });
    const counts = all.reduce<Record<string, number>>((m, c) => {
      m[c.status] = c._count._all;
      return m;
    }, {});

    return { agents, counts };
  }

  /** 多 Agent 定义列表 */
  async listDefs() {
    return this.prisma.agentDef.findMany({
      orderBy: [{ sort_order: 'asc' }, { created_at: 'asc' }],
      include: { model: { select: { id: true, name: true, provider: true, model: true } } },
    });
  }

  async getDef(id: string) {
    const def = await this.prisma.agentDef.findUnique({ where: { id }, include: { model: { select: { id: true, name: true, provider: true, model: true } } } });
    if (!def) throw new NotFoundException('Agent 定义不存在');
    return def;
  }

  async createDef(dto: any) {
    const exist = await this.prisma.agentDef.findUnique({ where: { key: dto.key } });
    if (exist) throw new BadRequestException('Agent key 已存在');
    return this.prisma.agentDef.create({ data: dto });
  }

  async updateDef(id: string, dto: any) {
    await this.getDef(id);
    return this.prisma.agentDef.update({ where: { id }, data: dto });
  }

  async deleteDef(id: string) {
    const def = await this.getDef(id);
    if (def.is_system) throw new BadRequestException('系统内置 Agent 不可删除');
    return this.prisma.agentDef.delete({ where: { id } });
  }

  /** 触发采集:调用真实爬虫抓取 crawler_sites 配置的站点,并记录任务状态 */
  async triggerCollect(dto: { limit?: number; topic?: string }) {
    const task = await this.prisma.agentTask.create({
      data: {
        task_type: 'collect',
        agent_id: (await this.prisma.agentDef.findFirst({ where: { key: 'collector' } }))?.id ?? null,
        status: 'running',
        progress: 10,
        payload: { limit: dto.limit ?? 20, topic: dto.topic ?? null },
        started_at: new Date(),
      },
    });

    // 异步执行,避免阻塞请求
    void this.runCollectTask(task.id);
    return { task_id: task.id, status: 'started' };
  }

  /** 执行采集并更新任务状态(失败自动重试一次) */
  private async runCollectTask(taskId: string) {
    try {
      const result = await this.crawlerService.crawlAll();
      await this.prisma.agentTask.update({
        where: { id: taskId },
        data: {
          status: 'completed',
          progress: 100,
          result: result as unknown as object,
          finished_at: new Date(),
        },
      });
    } catch (e: any) {
      // 重试一次
      try {
        const result = await this.crawlerService.crawlAll();
        await this.prisma.agentTask.update({
          where: { id: taskId },
          data: {
            status: 'completed',
            progress: 100,
            result: result as unknown as object,
            finished_at: new Date(),
          },
        });
        return;
      } catch (retryErr: any) {
        await this.prisma.agentTask.update({
          where: { id: taskId },
          data: {
            status: 'failed',
            error: retryErr?.message ?? String(retryErr),
            finished_at: new Date(),
          },
        });
      }
    }
  }
}
