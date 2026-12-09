/**
 * 研报中心 API 封装
 */

import { get, post, del } from '@/utils/request';
import type { ReportItem, Paginated } from '@/types';

/**
 * 研报列表
 * @param params - 查询参数（分页/关键词/类型/状态）
 * @returns 分页结果
 */
export function getReports(params: Record<string, unknown>) {
  return get<Paginated<ReportItem>>('/reports', params);
}

/**
 * 研报详情
 * @param id - 研报 ID
 * @returns 研报详情
 */
export function getReportDetail(id: string) {
  return get<ReportItem>('/reports/' + id);
}

/** 研报详情别名（与页面导入名保持一致） */
export const getReport = getReportDetail;

/**
 * 创建研报
 * @param data - 研报数据
 * @returns 创建结果
 */
export function createReport(data: Record<string, unknown>) {
  return post('/reports', data);
}

/**
 * 删除研报
 * @param id - 研报 ID
 */
export function deleteReport(id: string) {
  return del('/reports/' + id);
}

/**
 * LLM 生成研报正文(聚合引用文档)
 * @param id - 研报 ID
 */
export function generateReport(id: string) {
  return post(`/reports/${id}/generate`);
}
