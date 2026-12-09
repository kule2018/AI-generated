/**
 * 向量计算工具
 *
 * 【设计背景】
 * PostgreSQL 时代依赖 pgvector 扩展，可以直接用 `embedding <=> $1` 由数据库
 * 完成余弦距离排序并利用 IVFFlat/HNSW 索引加速。
 * 迁移到 MySQL 8.0 后不存在等价能力，因此向量相似度计算全部上移到应用层。
 *
 * 【性能优化思路】
 * 余弦相似度公式：cos(a,b) = dot(a,b) / (|a| * |b|)
 * 若每次检索都重算库内向量的模长 |b|，复杂度为 O(N*D)（N 条向量 × D 维）。
 * 优化手段有两层：
 *   1. 落库时预先计算并存储 |b|（document_chunks.embedding_norm），
 *      检索时只需算点积，省去一半浮点运算；
 *   2. 若向量已在写入前做过 L2 归一化（|a| = |b| = 1），
 *      余弦相似度直接退化为点积，可再省一次除法。
 * 此外提供 topK 选取函数，用小顶堆思想避免对全量结果排序（O(N log K) 而非 O(N log N)）。
 */

/**
 * 计算向量的 L2 范数（模长）
 *
 * @param vector - 输入向量
 * @returns 模长；空向量返回 0
 */
export function l2Norm(vector: number[]): number {
  let sum = 0;
  // 累加各分量平方，最后开方
  for (let i = 0; i < vector.length; i++) {
    sum += vector[i] * vector[i];
  }
  return Math.sqrt(sum);
}

/**
 * 计算两个向量的点积
 *
 * @param a - 向量 A
 * @param b - 向量 B
 * @returns 点积；维度不一致时返回 0（视为不相关，避免抛异常中断检索）
 */
export function dotProduct(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;

  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    sum += a[i] * b[i];
  }
  return sum;
}

/**
 * 计算余弦相似度（通用版，内部自行计算两侧模长）
 *
 * @param a - 向量 A
 * @param b - 向量 B
 * @returns 相似度，取值区间 [-1, 1]；异常输入返回 0
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;

  // 单次遍历同时累加点积与两侧平方和，减少内存访问次数
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }

  // 零向量无方向，相似度定义为 0
  if (normA === 0 || normB === 0) return 0;

  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * 计算余弦相似度（快速版，使用预存的模长）
 *
 * 适用场景：库内向量的 embedding_norm 已在写入时算好，
 * 查询向量的模长在一次检索中只需算一次并复用。
 *
 * @param query - 查询向量
 * @param queryNorm - 查询向量的模长（外部预先计算，循环外只算一次）
 * @param target - 库内候选向量
 * @param targetNorm - 库内向量的预存模长；若为空则实时计算
 * @returns 相似度 [-1, 1]
 */
export function fastCosineSimilarity(
  query: number[],
  queryNorm: number,
  target: number[],
  targetNorm?: number | null,
): number {
  if (query.length !== target.length || query.length === 0) return 0;

  // 库内模长缺失（历史数据未回填）时兜底实时计算
  const normB = targetNorm && targetNorm > 0 ? targetNorm : l2Norm(target);
  if (queryNorm === 0 || normB === 0) return 0;

  return dotProduct(query, target) / (queryNorm * normB);
}

/**
 * 从候选集中取相似度最高的 K 条
 *
 * 算法说明：
 * 直接对 N 条结果做全排序是 O(N log N)。当 N 远大于 K 时，
 * 维护一个大小为 K 的"最小值在前"的有序数组更划算：
 * 遍历时若当前分数不高于队尾最小值则直接跳过，
 * 否则用二分插入并弹出队尾，整体复杂度约 O(N log K)。
 *
 * @param items - 候选项数组
 * @param scoreOf - 取分函数
 * @param k - 需要的数量
 * @returns 按分数降序排列的前 K 条
 */
export function topK<T>(items: T[], scoreOf: (item: T) => number, k: number): T[] {
  if (k <= 0) return [];
  if (items.length <= k) {
    // 数量不足 K 时直接全排序即可
    return [...items].sort((a, b) => scoreOf(b) - scoreOf(a));
  }

  // heap 始终保持按分数降序排列，长度不超过 k
  const heap: { item: T; score: number }[] = [];

  for (const item of items) {
    const score = scoreOf(item);

    // 剪枝：已满且当前分数不优于最差项，无需插入
    if (heap.length === k && score <= heap[heap.length - 1].score) {
      continue;
    }

    // 二分查找插入位置（保持降序）
    let low = 0;
    let high = heap.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (heap[mid].score > score) {
        low = mid + 1;
      } else {
        high = mid;
      }
    }

    heap.splice(low, 0, { item, score });

    // 超出容量则丢弃分数最低的一项
    if (heap.length > k) {
      heap.pop();
    }
  }

  return heap.map((entry) => entry.item);
}

/**
 * 对向量做 L2 归一化（转为单位向量）
 *
 * 归一化后余弦相似度等价于点积，可显著降低检索计算量。
 * 建议在 embedding 写库前统一调用。
 *
 * @param vector - 原始向量
 * @returns 单位向量；零向量原样返回
 */
export function normalize(vector: number[]): number[] {
  const norm = l2Norm(vector);
  if (norm === 0) return vector;
  return vector.map((value) => value / norm);
}
