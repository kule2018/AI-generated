/**
 * 研报服务
 * 提供研报列表、详情、创建、发布与引用来源
 * LLM 生成:generateWithLLM 聚合引用文档调用 OpenAI 兼容接口生成正文
 */

import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { QueryReportDto } from './dto/query-report.dto.js';

interface CreateReportDto {
  title: string;
  subtitle?: string;
  reportType?: string;
  category?: string;
  content?: string;
  aiSummary?: string;
  documentIds?: string[];
  createdBy: string;
}

@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);
  private readonly openai: OpenAI | null;
  private readonly llmModel: string;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    // 未配置 LLM_API_KEY 时为 null,LLM 生成会返回明确提示
    const apiKey = config.get<string>('llm.apiKey');
    this.llmModel = config.get<string>('llm.model') ?? 'gpt-4o-mini';
    this.openai = apiKey
      ? new OpenAI({ apiKey, baseURL: config.get<string>('llm.baseUrl') })
      : null;
  }

  /**
   * 创建研报并绑定引用文档
   * @param dto - 研报参数
   * @returns 创建的研报
   */
  async create(dto: CreateReportDto) {
    return this.prisma.$transaction(async (tx) => {
      const report = await tx.report.create({
        data: {
          title: dto.title,
          subtitle: dto.subtitle,
          report_type: (dto.reportType as any) ?? 'deep',
          category: dto.category,
          content: dto.content,
          ai_summary: dto.aiSummary,
          source_count: dto.documentIds?.length ?? 0,
          status: 'published',
          created_by: dto.createdBy,
        },
      });

      if (dto.documentIds && dto.documentIds.length > 0) {
        await tx.reportItem.createMany({
          data: dto.documentIds.map((documentId, index) => ({
            report_id: report.id,
            document_id: documentId,
            sort_order: index,
          })),
        });
      }

      return report;
    });
  }

  /**
   * 分页查询研报列表
   * @param dto - 查询条件
   * @returns 分页结果
   */
  async findAll(dto: QueryReportDto) {
    const { page, limit, keyword, reportType, status, category, minImportance } = dto;

    const where: Record<string, unknown> = {};
    if (reportType) where.report_type = reportType;
    if (status) where.status = status;
    if (category) where.category = category;
    if (minImportance !== undefined) where.importance = { gte: minImportance };
    if (keyword) {
      // 注：MySQL 表使用 utf8mb4_unicode_ci 排序规则，contains 天然大小写不敏感，
      // Prisma 的 mode: 'insensitive' 仅 PostgreSQL/MongoDB 支持，MySQL 下需移除。
      where.OR = [
        { title: { contains: keyword } },
        { subtitle: { contains: keyword } },
        { ai_summary: { contains: keyword } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.report.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { created_at: 'desc' },
        select: {
          id: true,
          title: true,
          subtitle: true,
          report_type: true,
          category: true,
          ai_summary: true,
          source_count: true,
          importance: true,
          view_count: true,
          status: true,
          created_at: true,
        },
      }),
      this.prisma.report.count({ where }),
    ]);

    return { data, total, page, limit };
  }

  /**
   * 查询研报详情
   * @param id - 研报 ID
   * @returns 研报详情与引用来源
   */
  async findOne(id: string) {
    const report = await this.prisma.report.findUnique({
      where: { id },
      include: {
        items: {
          orderBy: { sort_order: 'asc' },
          include: {
            document: {
              select: {
                id: true,
                title: true,
                source_name: true,
                source_url: true,
                published_at: true,
              },
            },
          },
        },
        creator: {
          select: { id: true, nickname: true },
        },
      },
    });

    if (!report) {
      throw new NotFoundException('研报不存在');
    }

    // 增加阅读次数
    await this.prisma.report.update({
      where: { id },
      data: { view_count: { increment: 1 } },
    });

    return report;
  }

  /**
   * 删除研报（软删除）
   * @param id - 研报 ID
   */
  async remove(id: string) {
    await this.findOne(id);
    await this.prisma.report.delete({ where: { id } });
    return { id };
  }

  /**
   * LLM 生成研报正文(兑现官方 TODO #2)
   * 聚合研报引用文档的标题与摘要,调用 OpenAI 兼容接口生成正文与 AI 摘要
   * @param id - 研报 ID
   * @returns 生成后的研报(含 content / ai_summary)
   */
  async generateWithLLM(id: string) {
    const report = await this.prisma.report.findUnique({
      where: { id },
      include: {
        items: {
          include: {
            document: {
              select: { id: true, title: true, summary: true, content: true, source_name: true, published_at: true },
            },
          },
        },
      },
    });
    if (!report) throw new NotFoundException('研报不存在');

    if (!this.openai) {
      throw new NotFoundException(
        '未配置 LLM_API_KEY,无法生成研报。请在 .env 中配置 LLM_API_KEY / LLM_BASE_URL / LLM_MODEL。',
      );
    }

    const docs = report.items.map((i) => i.document).filter((d) => d);
    if (!docs.length) {
      throw new NotFoundException('研报未绑定引用文档,无法生成');
    }

    // 拼装素材(正文截断,控制 token)
    const materials = docs
      .map((d, idx) => {
        const body = (d.content ?? d.summary ?? '').slice(0, 1500);
        return `${idx + 1}. 《${d.title}》(${d.source_name ?? '未知来源'})\n${body}`;
      })
      .join('\n\n');

    const prompt = [
      `你是一名专业的金融情报分析师。请基于以下 ${docs.length} 篇参考素材,撰写一篇结构完整、观点清晰的中文深度研报。`,
      '',
      '要求:',
      '1. 结构:【核心观点】【市场背景】【详细分析】【风险提示】【结论】五个部分,使用 Markdown 标题与要点列表',
      '2. 语言精炼专业,避免空话套话;每个论点尽量引用素材中的事实',
      '3. 篇幅 800-1200 字',
      '',
      '参考素材:',
      materials,
    ].join('\n');

    this.logger.log(`[研报生成] 调用 ${this.llmModel} 生成研报 ${report.title}`);
    const resp = await this.openai.chat.completions.create({
      model: this.llmModel,
      temperature: 0.6,
      max_tokens: 3000,
      messages: [
        { role: 'system', content: '你是资深金融分析师,输出专业、克制、有依据的中文研报。' },
        { role: 'user', content: prompt },
      ],
    });
    const content = resp.choices[0]?.message?.content?.trim() ?? '';

    // 生成 AI 摘要(取正文开头概括,或单独一次简短生成)
    let aiSummary = content.slice(0, 150).replace(/\s+/g, ' ');
    try {
      const summaryResp = await this.openai.chat.completions.create({
        model: this.llmModel,
        temperature: 0.3,
        max_tokens: 200,
        messages: [
          { role: 'system', content: '用一句话(不超过 80 字)概括研报要点。' },
          { role: 'user', content: content.slice(0, 2000) },
        ],
      });
      aiSummary = summaryResp.choices[0]?.message?.content?.trim() || aiSummary;
    } catch {
      // 摘要生成失败时退化为截取正文开头
    }

    return this.prisma.report.update({
      where: { id },
      data: { content, ai_summary: aiSummary, status: 'published' },
    });
  }
}
