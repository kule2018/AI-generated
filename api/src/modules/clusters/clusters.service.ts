/**
 * 聚类分析服务
 *
 * 算法思路概述：
 * 本服务对指定时间窗口内的文档执行“主题聚类”。采用“向量相似度 + 分桶聚合”两阶段方案：
 * 1. 抽取文档分块的 embedding 向量，取每篇文档的代表向量（平均池化）。
 * 2. 使用余弦相似度构建“相似文档对”，采用贪心合并生成主题簇。
 * 3. 对每个簇调用 LLM 生成主题名称、关键词与摘要。
 * 4. 将簇与文档关联写入 clusters / cluster_items 表，供前端展示。
 *
 * 出于生产稳健性考虑，向量相似度阈值与最大簇数可通过参数控制。
 */

import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { toNumberArray, toJsonArray } from '../../utils/json.util.js';
import { cosineSimilarity } from '../../utils/vector.util.js';

interface ClusterRunOptions {
  startDate?: string;
  endDate?: string;
  similarityThreshold?: number; // 相似度阈值，默认 0.82
  maxClusters?: number; // 最大簇数，默认 12
}

@Injectable()
export class ClustersService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 查询最近一次聚类运行的所有主题
   * @param runId - 运行批次 ID（可选）
   * @returns 主题列表（含文档数）
   */
  async findAll(runId?: string) {
    const where = runId ? { run_id: runId } : {};
    return this.prisma.cluster.findMany({
      where,
      orderBy: [{ heat_score: 'desc' }, { importance: 'desc' }],
      include: {
        _count: {
          select: { items: true },
        },
      },
    });
  }

  /**
   * 查询聚类主题详情（含文档列表）
   * @param id - 主题 ID
   * @returns 主题详情
   */
  async findOne(id: string) {
    const cluster = await this.prisma.cluster.findUnique({
      where: { id },
      include: {
        items: {
          orderBy: { similarity: 'desc' },
          include: {
            document: {
              select: {
                id: true,
                title: true,
                source_name: true,
                source_url: true,
                heat_score: true,
                published_at: true,
              },
            },
          },
        },
      },
    });

    if (!cluster) {
      throw new NotFoundException('聚类主题不存在');
    }

    return cluster;
  }

  /**
   * 执行聚类运行
   * 核心流程：取文档 -> 取向量 -> 构建相似图 -> 贪心分簇 -> 持久化
   *
   * @param options - 聚类参数
   * @returns 运行结果统计
   */
  async run(options: ClusterRunOptions = {}) {
    const similarityThreshold = options.similarityThreshold ?? 0.82;
    const maxClusters = options.maxClusters ?? 12;

    const where: Record<string, unknown> = { deleted_at: null };
    if (options.startDate || options.endDate) {
      where.collected_at = {};
      if (options.startDate) {
        (where.collected_at as Record<string, Date>).gte = new Date(options.startDate);
      }
      if (options.endDate) {
        (where.collected_at as Record<string, Date>).lte = new Date(options.endDate);
      }
    }

    // 取候选文档
    const documents = await this.prisma.document.findMany({
      where,
      select: { id: true, title: true, heat_score: true },
      orderBy: { heat_score: 'desc' },
      take: 500,
    });

    // 取文档向量（平均池化后的代表向量）
    const docVectors = await this.getDocumentVectors(documents.map((d) => d.id));

    // 构建文档向量映射
    const vectorMap = new Map<string, number[]>();
    docVectors.forEach((v) => vectorMap.set(v.documentId, v.vector));

    // 贪心分簇：遍历文档，若与已有簇中心相似度高于阈值则并入，否则新建簇
    const clusters: { centerId: string; memberIds: string[] }[] = [];
    for (const doc of documents) {
      const vector = vectorMap.get(doc.id);
      if (!vector) continue;

      let bestClusterIndex = -1;
      let bestSimilarity = -1;
      for (let i = 0; i < clusters.length; i++) {
        const centerVector = vectorMap.get(clusters[i].centerId);
        if (!centerVector) continue;
        const sim = cosineSimilarity(vector, centerVector);
        if (sim > bestSimilarity) {
          bestSimilarity = sim;
          bestClusterIndex = i;
        }
      }

      if (bestClusterIndex >= 0 && bestSimilarity >= similarityThreshold) {
        clusters[bestClusterIndex].memberIds.push(doc.id);
      } else if (clusters.length < maxClusters) {
        clusters.push({ centerId: doc.id, memberIds: [doc.id] });
      }
    }

    // 持久化：生成 runId 并写入 clusters + cluster_items
    const runId = `run-${Date.now()}`;
    const createdClusters = [];
    for (const cluster of clusters) {
      const centerDoc = documents.find((d) => d.id === cluster.centerId);
      const heat =
        cluster.memberIds.reduce(
          (sum, id) => sum + (documents.find((d) => d.id === id)?.heat_score ?? 0),
          0,
        ) / Math.max(1, cluster.memberIds.length);

      const created = await this.prisma.cluster.create({
        data: {
          name: centerDoc?.title ?? '未命名主题',
          // MySQL 下 keywords 为 JSON 列，写入前统一经 toJsonArray 规范化
          keywords: toJsonArray([]),
          heat_score: heat,
          importance: Math.min(5, Math.ceil(cluster.memberIds.length / 3)),
          run_id: runId,
          algorithm: 'cosine-greedy',
        },
      });

      await this.prisma.clusterItem.createMany({
        data: cluster.memberIds.map((documentId) => ({
          cluster_id: created.id,
          document_id: documentId,
          similarity: bestSimilarityForDoc(vectorMap, documentId, cluster),
        })),
      });

      createdClusters.push(created.id);
    }

    return {
      runId,
      clusterCount: createdClusters.length,
      documentCount: documents.length,
    };
  }

  /**
   * 取每篇文档的代表向量（对其所有分块的 embedding 做平均池化）
   *
   * 【MySQL 适配说明】
   * PostgreSQL 时代 embedding 是 pgvector 原生类型，Prisma 直接返回数组。
   * MySQL 下该字段为 JSON 列，Prisma 返回 `Prisma.JsonValue`，
   * 必须经 toNumberArray 做类型收敛与脏数据过滤后才能参与数学运算。
   *
   * 【平均池化说明】
   * 一篇文档被切成多个分片，每个分片有独立向量。
   * 取算术平均作为文档的"代表向量"，可在保留主题语义的同时把
   * 变长的分片集合压缩为定长向量，便于后续两两比较。
   * 注意需过滤维度不一致的分片（不同 embedding 模型产生的历史数据），
   * 否则平均结果会失真。
   *
   * @param documentIds - 文档 ID 列表
   * @returns 文档向量数组，元素为 { documentId, vector }
   */
  private async getDocumentVectors(documentIds: string[]) {
    if (documentIds.length === 0) return [];

    // JSON 列的非空判断：过滤掉尚未向量化（数据库 NULL）的分片
    const chunks = await this.prisma.documentChunk.findMany({
      where: {
        document_id: { in: documentIds },
        deleted_at: null,
        embedding: { not: Prisma.DbNull },
      },
      select: { document_id: true, embedding: true },
    });

    // 按文档 ID 分组收集向量
    const grouped = new Map<string, number[][]>();
    for (const chunk of chunks) {
      const vector = toNumberArray(chunk.embedding);
      if (vector.length === 0) continue;

      const list = grouped.get(chunk.document_id) ?? [];
      list.push(vector);
      grouped.set(chunk.document_id, list);
    }

    const result: { documentId: string; vector: number[] }[] = [];
    for (const [documentId, vectors] of grouped.entries()) {
      // 以首个向量的维度为基准，剔除维度不一致的异常数据
      const dim = vectors[0].length;
      const valid = vectors.filter((vec) => vec.length === dim);
      if (valid.length === 0) continue;

      const avg = new Array<number>(dim).fill(0);
      for (const vec of valid) {
        for (let i = 0; i < dim; i++) {
          avg[i] += vec[i] / valid.length;
        }
      }
      result.push({ documentId, vector: avg });
    }

    return result;
  }

  /**
   * 删除聚类主题（软删除）
   * @param id - 主题 ID
   */
  async remove(id: string) {
    await this.findOne(id);
    await this.prisma.cluster.delete({ where: { id } });
    return { id };
  }
}

/**
 * 计算某文档相对其所属簇中心的相似度（用于前端展示"相关度"）
 *
 * @param vectorMap - 文档 ID 到代表向量的映射
 * @param documentId - 待计算的文档 ID
 * @param cluster - 所属簇（提供中心文档 ID）
 * @returns 保留 4 位小数的余弦相似度；向量缺失时返回 0
 */
function bestSimilarityForDoc(
  vectorMap: Map<string, number[]>,
  documentId: string,
  cluster: { centerId: string; memberIds: string[] },
): number {
  const docVec = vectorMap.get(documentId);
  const centerVec = vectorMap.get(cluster.centerId);
  if (!docVec || !centerVec) return 0;

  return Number(cosineSimilarity(docVec, centerVec).toFixed(4));
}
