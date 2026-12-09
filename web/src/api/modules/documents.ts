/**
 * 文档素材 API 封装
 */

import { get, post, del } from '@/utils/request';
import type { DocumentItem, Paginated } from '@/types';

/**
 * 文档列表
 * @param params - 查询参数
 * @returns 分页结果
 */
export function getDocuments(params: Record<string, unknown>) {
  return get<Paginated<DocumentItem>>('/documents', params);
}

/**
 * 文档详情
 * @param id - 文档 ID
 * @returns 文档详情
 */
export function getDocumentDetail(id: string) {
  return get('/documents/' + id);
}

/**
 * 创建文档
 * @param data - 文档数据
 */
export function createDocument(data: Record<string, unknown>) {
  return post('/documents', data);
}

/**
 * 删除文档
 * @param id - 文档 ID
 */
export function deleteDocument(id: string) {
  return del('/documents/' + id);
}

/**
 * 热门标签
 * @returns 标签列表
 */
export function getHotTags() {
  return get('/documents/tags/hot');
}
