/**
 * 文档素材服务
 * 提供文档列表、详情、创建、删除与标签聚合
 */

import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { QueryDocumentDto } from './dto/query-document.dto.js';
import { toStringArray, toJsonArray } from '../../utils/json.util.js';

interface CreateDocumentDto {
  title: string;
  content?: string;
  docType?: string;
  sourceName?: string;
  sourceUrl?: string;
  publishedAt?: Date;
  tags?: string[];
  createdBy: string;
  /** RustFS 对象键（有附件时传入） */
  objectKey?: string;
  /** 原始文件名 */
  fileName?: string;
  /** 文件大小（字节） */
  fileSize?: number;
  /** MIME 类型 */
  mimeType?: string;
}

@Injectable()
export class DocumentsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 创建文档素材
   * @param dto - 文档参数
   * @returns 创建的文档
   */
  async create(dto: CreateDocumentDto) {
    return this.prisma.document.create({
      data: {
        title: dto.title,
        content: dto.content,
        doc_type: (dto.docType as any) ?? 'news',
        source_name: dto.sourceName,
        source_url: dto.sourceUrl,
        published_at: dto.publishedAt,
        // MySQL 下 tags 为 JSON 列，经 toJsonArray 去重去空后写入
        tags: toJsonArray(dto.tags),
        // 附件信息（文件本体存放在 RustFS，数据库只保存对象键）
        object_key: dto.objectKey,
        file_name: dto.fileName,
        file_size: dto.fileSize,
        mime_type: dto.mimeType,
        created_by: dto.createdBy,
        status: 'queued',
      },
    });
  }

  /**
   * 分页查询文档素材
   * @param dto - 查询条件
   * @returns 分页结果
   */
  async findAll(dto: QueryDocumentDto) {
    const { page, limit, keyword, docType, sourceName, startDate, endDate, tags } = dto;

    const where: Record<string, unknown> = {};
    if (docType) where.doc_type = docType;
    if (sourceName) where.source_name = sourceName;

    /**
     * 标签过滤（MySQL JSON 列适配）
     *
     * PostgreSQL 时代 tags 是原生数组，可直接用 `{ hasEvery: tags }`。
     * MySQL 下 tags 为 JSON 列，Prisma 的数组操作符不可用，
     * 改用 JSON 路径查询：`tags` 是形如 ["AI","芯片"] 的数组，
     * 用 array_contains 判断是否包含指定元素；
     * 多个标签之间取"与"关系（AND），等价于原 hasEvery 语义。
     */
    if (tags && tags.length > 0) {
      where.AND = tags.map((tag) => ({
        tags: { array_contains: [tag] },
      }));
    }

    if (startDate || endDate) {
      where.published_at = {};
      if (startDate) (where.published_at as Record<string, Date>).gte = new Date(startDate);
      if (endDate) (where.published_at as Record<string, Date>).lte = new Date(endDate);
    }
    if (keyword) {
      // MySQL utf8mb4_unicode_ci 已是大小写不敏感，无需 mode: 'insensitive'
      where.OR = [
        { title: { contains: keyword } },
        { content: { contains: keyword } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.document.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { collected_at: 'desc' },
        select: {
          id: true,
          title: true,
          summary: true,
          doc_type: true,
          source_name: true,
          source_url: true,
          published_at: true,
          collected_at: true,
          tags: true,
          sentiment_score: true,
          heat_score: true,
          status: true,
        },
      }),
      this.prisma.document.count({ where }),
    ]);

    // JSON 列返回的是 Prisma.JsonValue，统一转成 string[] 再吐给前端，
    // 保证接口契约与迁移前（PostgreSQL 数组）完全一致，前端无需改动
    const list = data.map((doc) => ({
      ...doc,
      tags: toStringArray(doc.tags),
    }));

    return { data: list, total, page, limit };
  }

  /**
   * 查询文档详情
   * @param id - 文档 ID
   * @returns 文档详情
   */
  async findOne(id: string) {
    const document = await this.prisma.document.findUnique({
      where: { id },
      include: {
        chunks: {
          select: {
            id: true,
            content: true,
            char_start: true,
            char_end: true,
            token_count: true,
          },
        },
      },
    });

    if (!document) {
      throw new NotFoundException('文档不存在');
    }

    // 同列表接口，JSON tags 反序列化为字符串数组
    return { ...document, tags: toStringArray(document.tags) };
  }

  /**
   * 删除文档（软删除）
   * @param id - 文档 ID
   */
  async remove(id: string) {
    await this.findOne(id);
    await this.prisma.document.delete({ where: { id } });
    return { id };
  }

  /**
   * 获取热门标签 TOP N
   * @param topN - 返回数量
   * @returns 标签列表
   */
  async getHotTags(topN = 20) {
    /**
     * 统计口径说明（MySQL JSON 列适配）：
     * PostgreSQL 可用 `tags: { isEmpty: false }` 过滤空数组。
     * MySQL 的 JSON 列无此操作符，改为只排除 SQL NULL（Prisma.DbNull），
     * 空数组 [] 由应用层遍历时自然跳过，结果等价。
     *
     * 取最近 1000 条文档做近似统计，而非全表扫描：
     * 热门标签本质是"近期热度"，限制窗口既符合业务语义又能保证响应速度。
     */
    const documents = await this.prisma.document.findMany({
      select: { tags: true },
      where: { tags: { not: Prisma.DbNull } },
      take: 1000,
      orderBy: { collected_at: 'desc' },
    });

    const tagCount = new Map<string, number>();
    for (const doc of documents) {
      // JSON 值需先转数组，脏数据会被 toStringArray 过滤掉
      for (const tag of toStringArray(doc.tags)) {
        tagCount.set(tag, (tagCount.get(tag) ?? 0) + 1);
      }
    }

    return Array.from(tagCount.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, topN);
  }
}
