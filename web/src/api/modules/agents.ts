/**
 * 多 Agent 管理 API
 */
import { get, post, put, del } from '@/utils/request'
import type { AgentDef, AgentDefInput, AgentStatusResponse } from '@/types'

export function getAgentDefs() {
  return get<AgentDef[]>('/agents/defs')
}

export function getAgentDef(id: string) {
  return get<AgentDef>(`/agents/defs/${id}`)
}

export function createAgentDef(payload: AgentDefInput) {
  return post<AgentDef>('/agents/defs', payload)
}

export function updateAgentDef(id: string, payload: AgentDefInput) {
  return put<AgentDef>(`/agents/defs/${id}`, payload)
}

export function deleteAgentDef(id: string) {
  return del<void>(`/agents/defs/${id}`)
}

export function getAgentStatus() {
  return get<AgentStatusResponse>('/agents/status')
}
