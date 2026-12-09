/**
 * 实时监控 API 封装
 */

import { get, post, patch, del } from '@/utils/request';
import type { MonitorTopic, AgentTask, Paginated, AgentStatusPayload } from '@/types';

/**
 * 监控主题列表
 * @returns 主题数组
 */
export function getMonitorTopics() {
  return get<MonitorTopic[]>('/system/monitor-topics');
}

/**
 * 创建监控主题
 * @param data - 主题数据
 */
export function createMonitorTopic(data: Record<string, unknown>) {
  return post('/system/monitor-topics', data);
}

/**
 * 更新监控主题
 * @param id - 主题 ID
 * @param data - 更新字段
 */
export function updateMonitorTopic(id: string, data: Record<string, unknown>) {
  return patch('/system/monitor-topics/' + id, data);
}

/**
 * 删除监控主题
 * @param id - 主题 ID
 */
export function deleteMonitorTopic(id: string) {
  return del('/system/monitor-topics/' + id);
}

/**
 * Agent 任务列表
 * @param params - 分页/类型参数
 * @returns 分页结果
 */
export function getAgentTasks(params: Record<string, unknown>) {
  return get<Paginated<AgentTask>>('/agents/tasks', params);
}

/**
 * Agent 运行状态与系统资源指标
 * @returns Agent 状态、管道进度、资源占用与日志
 */
export function getAgentsStatus() {
  return get<AgentStatusPayload>('/agents/status');
}

/**
 * 触发采集任务
 */
export function triggerCollect() {
  return post('/agents/collect');
}

/**
 * 触发聚类任务
 * @param params - 聚类参数
 */
export function triggerCluster(params: Record<string, unknown>) {
  return post('/agents/cluster', params);
}
