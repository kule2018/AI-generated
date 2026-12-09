/**
 * 聚类分析 API 封装
 */

import { get, post, del } from '@/utils/request';
import type { ClusterTopic } from '@/types';

/**
 * 聚类主题列表
 * @param runId - 运行批次 ID（可选）
 * @returns 主题数组
 */
export function getClusters(runId?: string) {
  return get<ClusterTopic[]>('/clusters', runId ? { runId } : {});
}

/**
 * 聚类主题详情
 * @param id - 主题 ID
 * @returns 主题详情（含文档）
 */
export function getClusterDetail(id: string) {
  return get('/clusters/' + id);
}

/**
 * 执行聚类分析
 * @param params - 聚类参数
 * @returns 运行结果
 */
export function runCluster(params: Record<string, unknown>) {
  return post('/clusters/run', params);
}

/**
 * 删除聚类主题
 * @param id - 主题 ID
 */
export function deleteCluster(id: string) {
  return del('/clusters/' + id);
}
