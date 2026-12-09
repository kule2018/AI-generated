/**
 * 系统配置 API 封装
 */

import { get, post, patch, del } from '@/utils/request';
import type { SystemConfig, CrawlerSite, SystemHealth } from '@/types';

/**
 * 获取系统配置
 * @returns 系统配置
 */
export function getSystemConfig() {
  return get<SystemConfig>('/system/config');
}

/**
 * 更新系统配置
 * @param data - 配置字段
 */
export function updateSystemConfig(data: Record<string, unknown>) {
  return patch('/system/config', data);
}

/**
 * 爬虫站点列表
 * @returns 站点数组
 */
export function getCrawlerSites() {
  return get<CrawlerSite[]>('/system/crawler-sites');
}

/**
 * 创建爬虫站点
 * @param data - 站点数据
 */
export function createCrawlerSite(data: Record<string, unknown>) {
  return post('/system/crawler-sites', data);
}

/**
 * 更新爬虫站点
 * @param id - 站点 ID
 * @param data - 站点数据
 */
export function updateCrawlerSite(id: string, data: Record<string, unknown>) {
  return patch('/system/crawler-sites/' + id, data);
}

/**
 * 删除爬虫站点
 * @param id - 站点 ID
 */
export function deleteCrawlerSite(id: string) {
  return del('/system/crawler-sites/' + id);
}

/**
 * 获取系统统计概览
 * @returns 统计数据
 */
export function getSystemStats() {
  return get('/system/stats');
}

/**
 * 系统健康探测（顶栏实时状态，登录即可访问）
 * @returns 健康状态
 */
export function getHealth() {
  return get<SystemHealth>('/system/health');
}

/**
 * 今日运行指标
 * @returns 今日采集 / 去重 / 聚类 / 研报
 */
export function getTodayStats() {
  return get('/system/stats/today');
}

/**
 * 近 N 日趋势
 * @param days - 天数
 * @returns 趋势数组
 */
export function getStatsTrend(days = 7) {
  return get('/system/stats/trend', { days });
}
