/**
 * 每日简报 API 封装
 */

import { get, post } from '@/utils/request';
import type { DailyBrief } from '@/types';

/**
 * 按日期查询简报
 * @param date - 日期字符串（YYYY-MM-DD）
 * @returns 简报记录或 null
 */
export function getBriefByDate(date: string) {
  return get<DailyBrief | null>('/daily-briefs/date', { date });
}

/**
 * 最近简报列表
 * @param limit - 返回数量
 * @returns 简报数组
 */
export function getRecentBriefs(limit = 7) {
  return get<DailyBrief[]>('/daily-briefs/recent', { limit });
}

/**
 * 手动生成简报
 * @param date - 日期字符串
 * @returns 生成结果
 */
export function generateBrief(date: string) {
  return post('/daily-briefs/generate', { date });
}
