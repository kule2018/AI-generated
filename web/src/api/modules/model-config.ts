/**
 * AI 模型配置管理 API
 */
import { get, post, put, del } from '@/utils/request'
import type { ModelConfig, ModelConfigInput } from '@/types'

export function getModelConfigs(params?: { type?: string; enabledOnly?: boolean }) {
  const qs = new URLSearchParams()
  if (params?.type) qs.set('type', params.type)
  if (params?.enabledOnly) qs.set('enabledOnly', 'true')
  const q = qs.toString()
  return get<ModelConfig[]>(`/model-config/list${q ? '?' + q : ''}`)
}

export function getModelConfig(id: string) {
  return get<ModelConfig>(`/model-config/${id}`)
}

export function createModelConfig(payload: ModelConfigInput) {
  return post<ModelConfig>('/model-config', payload)
}

export function updateModelConfig(id: string, payload: ModelConfigInput) {
  return put<ModelConfig>(`/model-config/${id}`, payload)
}

export function deleteModelConfig(id: string) {
  return del<void>(`/model-config/${id}`)
}

export function setDefaultModelConfig(id: string) {
  return post<ModelConfig>(`/model-config/${id}/default`, {})
}

export function testModelConfig(payload: ModelConfigInput) {
  return post<{ ok: boolean; message: string }>('/model-config/test', payload)
}
