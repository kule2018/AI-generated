/**
 * 智能搜索服务（MySQL 版）
 *
 * 【整体检索策略】
 * 采用"关键词召回 + 向量重排"的两阶段混合检索：
 *
 * 阶段一 — 关键词召回（数据库侧）
 *   使用 MySQL 的 FULLTEXT + ngram 分词索引执行 MATCH ... AGAINST，
 *   在毫秒级从百万级文档中筛出候选集。ngram 为 bigram（2 字）切分，
 *   因此查询词长度 < 2 时全文索引无法命中，此时自动退化为 LIKE 模糊匹配。
 *
 * 阶段二 — 向量语义重排（应用侧）
 *   MySQL 不具备 pgvector 的向量索引能力，无法在库内做 ANN 检索。
 *   因此改为：先用阶段一的候选文档 ID 限定范围，
 *   仅加载这批文档的分片向量（数据量可控），
 *   在 Node 进程内计算余弦相似度并重排。
 *   借助 document_chunks.embedding_norm 预存模长，单次比较只需一次点积。
 *
 * 阶段三 — 分数融合
 *   最终得分 = 关键词得分 × 0.6 + 语义相似度 × 0.4。
 *   若 embedding 服务未配置，权重自动全部回退给关键词通道。
 */

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import OpenAI from 'openai';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { toNumberArray } from '../../utils/json.util.js';
import { l2Norm, fastCosineSimilarity } from '../../utils/vector.util.js';

/** 关键词召回结果行（原生 SQL 返回结构） */
interface KeywordRow {
  id: string;
  /** MySQL MATCH AGAINST 返回的相关度分值（非归一化） */
  score: number;
}

@Injectable()
export class SearchService {
  private readonly logger = new Logger(SearchService.name);
  private readonly openai: OpenAI | null;
  private readonly embeddingModel: string;

  /** 向量重排时最多加载的分片数量，防止候选集过大拖垮内存 */
  private readonly MAX_RERANK_CHUNKS = 2000;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    // 若配置了 embedding 密钥，则初始化客户端；否则为 null（纯关键词退化模式）
    const apiKey = config.get<string>('embedding.apiKey');
    this.embeddingModel = config.get<string>('embedding.model') ?? 'text-embedding-3-small';

    this.openai = apiKey
      ? new OpenAI({ apiKey, baseURL: config.get<string>('embedding.baseUrl') })
      : null;
  }

  /**
   * 执行混合搜索
   *
   * @param query - 用户查询词
   * @param limit - 返回条数上限
   * @param filters - 附加过滤条件（文档类型、采集时间区间）
   * @returns 文档列表，每项附带 relevance 相关度分值
   */
  async search(
    query: string,
    limit = 20,
    filters: { docType?: string; startDate?: string; endDate?: string } = {},
  ) {
    const keyword = query.trim();
    if (!keyword) return [];

    // ---------- 阶段一：关键词召回 ----------
    // 召回数量取 limit 的 5 倍，为后续向量重排预留足够候选空间
    const candidateSize = Math.min(limit * 5, 200);
    const keywordRows = await this.keywordRecall(keyword, candidateSize, filters);

    if (keywordRows.length === 0) return [];

    // 将 MySQL 的原始相关度归一化到 [0,1]，便于与余弦相似度融合
    const maxScore = Math.max(...keywordRows.map((r) => r.score), 1e-6);
    const keywordScore = new Map<string, number>();
    for (const row of keywordRows) {
      keywordScore.set(row.id, row.score / maxScore);
    }

    const candidateIds = keywordRows.map((r) => r.id);

    // ---------- 阶段二：向量语义重排 ----------
    const semanticScore = await this.semanticRerank(keyword, candidateIds);

    // ---------- 阶段三：分数融合 ----------
    // 无语义通道时，关键词权重提升至 1.0，保证分数量纲一致
    const hasSemantic = semanticScore.size > 0;
    const keywordWeight = hasSemantic ? 0.6 : 1.0;
    const semanticWeight = hasSemantic ? 0.4 : 0;

    const scoreMap = new Map<string, number>();
    for (const id of candidateIds) {
      const kw = keywordScore.get(id) ?? 0;
      const sem = semanticScore.get(id) ?? 0;
      scoreMap.set(id, kw * keywordWeight + sem * semanticWeight);
    }

    // 按总分降序取前 limit 条
    const sortedIds = Array.from(scoreMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([id]) => id);

    if (sortedIds.length === 0) return [];

    // ---------- 批量补全文档详情 ----------
    const documents = await this.prisma.document.findMany({
      where: { id: { in: sortedIds } },
      select: {
        id: true,
        title: true,
        summary: true,
        doc_type: true,
        source_name: true,
        source_url: true,
        published_at: true,
        tags: true,
        heat_score: true,
        sentiment_score: true,
      },
    });

    // findMany 不保证顺序，这里按打分顺序重新组装
    const docMap = new Map(documents.map((d) => [d.id, d]));
    return sortedIds
      .map((id) => docMap.get(id))
      .filter((doc): doc is NonNullable<typeof doc> => Boolean(doc))
      .map((doc) => ({
        ...doc,
        relevance: Number((scoreMap.get(doc.id) ?? 0).toFixed(4)),
      }));
  }

  /**
   * 关键词召回：优先走 MySQL FULLTEXT(ngram) 索引，短词退化为 LIKE
   *
   * 为什么用原生 SQL：
   * Prisma 对 MySQL 的 fullTextSearch 支持有限且无法指定 ngram 解析器，
   * 而 MATCH ... AGAINST IN BOOLEAN MODE 能够精确控制匹配行为并返回相关度分。
   *
   * @param keyword - 查询词
   * @param limit - 召回数量
   * @param filters - 过滤条件
   * @returns 候选文档 ID 与相关度
   */
  private async keywordRecall(
    keyword: string,
    limit: number,
    filters: { docType?: string; startDate?: string; endDate?: string },
  ): Promise<KeywordRow[]> {
    // 动态拼装过滤条件片段，使用参数化避免 SQL 注入
    const conditions: Prisma.Sql[] = [Prisma.sql`d.deleted_at IS NULL`];

    if (filters.docType) {
      conditions.push(Prisma.sql`d.doc_type = ${filters.docType}`);
    }
    if (filters.startDate) {
      conditions.push(Prisma.sql`d.collected_at >= ${new Date(filters.startDate)}`);
    }
    if (filters.endDate) {
      conditions.push(Prisma.sql`d.collected_at <= ${new Date(filters.endDate)}`);
    }

    // ngram 分词最小单元为 2 字，单字查询无法命中全文索引
    const useFulltext = keyword.length >= 2;

    try {
      if (useFulltext) {
        // BOOLEAN MODE 下用双引号包裹实现短语匹配，
        // 同时转义内部双引号，防止破坏检索表达式
        const safeKeyword = `"${keyword.replace(/"/g, '')}"`;

        const sql = Prisma.sql`
          SELECT d.id AS id,
                 MATCH(d.title, d.summary, d.content) AGAINST(${safeKeyword} IN BOOLEAN MODE) AS score
          FROM documents d
          WHERE ${Prisma.join(conditions, ' AND ')}
            AND MATCH(d.title, d.summary, d.content) AGAINST(${safeKeyword} IN BOOLEAN MODE)
          ORDER BY score DESC
          LIMIT ${limit}
        `;
        const rows = await this.prisma.$queryRaw<KeywordRow[]>(sql);
        if (rows.length > 0) {
          // MySQL DECIMAL/FLOAT 可能以字符串返回，统一转数字
          return rows.map((r) => ({ id: r.id, score: Number(r.score) }));
        }
        // 全文索引无结果时继续走 LIKE 兜底（例如生僻词被分词器切碎）
      }

      // LIKE 兜底：标题命中权重高于正文，用 CASE 表达式模拟相关度
      const like = `%${keyword}%`;
      const sql = Prisma.sql`
        SELECT d.id AS id,
               (CASE WHEN d.title LIKE ${like} THEN 2 ELSE 0 END
                + CASE WHEN d.summary LIKE ${like} THEN 1 ELSE 0 END
                + CASE WHEN d.content LIKE ${like} THEN 1 ELSE 0 END) AS score
        FROM documents d
        WHERE ${Prisma.join(conditions, ' AND ')}
          AND (d.title LIKE ${like} OR d.summary LIKE ${like} OR d.content LIKE ${like})
        ORDER BY score DESC, d.collected_at DESC
        LIMIT ${limit}
      `;
      const rows = await this.prisma.$queryRaw<KeywordRow[]>(sql);
      return rows.map((r) => ({ id: r.id, score: Number(r.score) }));
    } catch (error) {
      this.logger.error(`关键词召回失败: ${(error as Error).message}`);
      return [];
    }
  }

  /**
   * 向量语义重排
   *
   * 实现思路（MySQL 无向量索引下的折中方案）：
   * 1. 调用 embedding 模型把查询词转为向量，并预先算出其模长（循环外只算一次）。
   * 2. 只加载"关键词阶段召回到的文档"的分片向量，把计算量从全库降到候选集。
   * 3. 逐分片计算余弦相似度，取每篇文档所有分片中的最大值作为该文档得分
   *    （最大池化：只要文档中有一段高度相关，就应被判定为相关）。
   *
   * @param query - 查询词
   * @param candidateIds - 关键词阶段召回的候选文档 ID
   * @returns 文档 ID -> 语义相似度 [0,1]
   */
  private async semanticRerank(
    query: string,
    candidateIds: string[],
  ): Promise<Map<string, number>> {
    const result = new Map<string, number>();

    // 未配置 embedding 服务或无候选集时，直接返回空（退化为纯关键词）
    if (!this.openai || candidateIds.length === 0) return result;

    try {
      // 生成查询向量
      const response = await this.openai.embeddings.create({
        model: this.embeddingModel,
        input: query,
      });
      const queryVector = response.data[0].embedding;
      // 查询向量模长只需计算一次，供后续所有比较复用
      const queryNorm = l2Norm(queryVector);
      if (queryNorm === 0) return result;

      // 仅拉取候选文档的分片向量，避免全表扫描
      const chunks = await this.prisma.documentChunk.findMany({
        where: {
          document_id: { in: candidateIds },
          deleted_at: null,
          // embedding 为 JSON 列，过滤掉尚未向量化的分片
          embedding: { not: Prisma.DbNull },
        },
        select: {
          document_id: true,
          embedding: true,
          embedding_norm: true,
          embedding_dim: true,
        },
        take: this.MAX_RERANK_CHUNKS,
      });

      for (const chunk of chunks) {
        const vector = toNumberArray(chunk.embedding);

        // 维度不一致说明该分片由旧模型生成，跳过以免产生错误相似度
        if (vector.length === 0 || vector.length !== queryVector.length) continue;

        const similarity = fastCosineSimilarity(
          queryVector,
          queryNorm,
          vector,
          chunk.embedding_norm,
        );

        // 最大池化：保留该文档所有分片中的最高相似度
        const prev = result.get(chunk.document_id) ?? -1;
        if (similarity > prev) {
          result.set(chunk.document_id, similarity);
        }
      }

      // 余弦相似度区间为 [-1,1]，线性映射到 [0,1] 以便与关键词分数融合
      for (const [id, score] of result.entries()) {
        result.set(id, (score + 1) / 2);
      }
    } catch (error) {
      // 语义通道失败不应影响整体搜索，静默退化
      this.logger.warn(`语义重排失败，已退化为关键词搜索: ${(error as Error).message}`);
      result.clear();
    }

    return result;
  }
}
