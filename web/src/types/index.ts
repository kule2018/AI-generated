/**
 * 全局类型定义
 * 定义后端响应结构、用户、文档、研报等核心实体类型
 */

// 后端统一响应结构
export interface ApiResponse<T = unknown> {
  code: number;
  message: string;
  data: T;
  total?: number;
  page?: number;
  limit?: number;
}

// 分页响应封装
export interface Paginated<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
}

// 当前登录用户
export interface CurrentUser {
  id: string;
  username: string;
  nickname?: string;
  departmentId?: string;
  roles: string[];
}

// 文档实体（列表展示用）
export interface DocumentItem {
  id: string;
  title: string;
  summary?: string;
  doc_type: 'news' | 'report' | 'webpage' | 'pdf';
  source_name?: string;
  source_url?: string;
  published_at?: string;
  collected_at?: string;
  tags: string[];
  sentiment_score?: number;
  heat_score?: number;
  status: string;
}

// 研报实体
export interface ReportItem {
  id: string;
  title: string;
  subtitle?: string;
  report_type: 'deep' | 'flash';
  category?: string;
  content?: string;
  ai_summary?: string;
  source_count: number;
  importance: number;
  view_count: number;
  status: string;
  created_at: string;
  fav?: boolean;
  items?: ReportSourceItem[];
}

// 研报信息来源（来自 report_items.document）
export interface ReportSourceItem {
  id: string;
  sort_order: number;
  note?: string;
  document?: {
    id: string;
    title: string;
    source_name?: string;
    source_url?: string;
    published_at?: string;
  };
}

// 每日简报
export interface DailyBrief {
  id: string;
  brief_date: string;
  title: string;
  top_news?: TopNewsItem[];
  deep_reports?: BriefReport[];
  industry_news?: IndustryNews[];
  market_sentiment?: MarketSentiment;
  tomorrow_focus?: string[];
  status: string;
}

export interface TopNewsItem {
  id: string;
  title: string;
  source?: string;
  heat?: number;
}

export interface BriefReport {
  id: string;
  title: string;
  summary?: string;
  importance: number;
}

export interface IndustryNews {
  source: string;
  count: number;
  avg_sentiment: number;
}

export interface MarketSentiment {
  score: number;
  level: string;
  sample_count: number;
}

// 聚类主题
export interface ClusterTopic {
  id: string;
  name: string;
  summary?: string;
  keywords: string[];
  heat_score?: number;
  importance: number;
  run_id: string;
  algorithm?: string;
  _count?: { items: number };
}

// Agent 任务
export interface AgentTask {
  id: string;
  task_type: string;
  status: string;
  progress: number;
  result?: Record<string, unknown>;
  error?: string;
  retry_count?: number;
  started_at?: string;
  finished_at?: string;
  created_at: string;
}

// 监控主题
export interface MonitorTopic {
  id: string;
  name: string;
  keywords: string;
  is_enabled: boolean;
  sort_order: number;
}

// 爬虫站点
export interface CrawlerSite {
  id: string;
  name: string;
  url: string;
  category?: string;
  selector?: string;
  is_enabled: boolean;
}

// 系统配置
export interface SystemConfig {
  id: string;
  collect_cron: string;
  brief_time: string;
  push_api_enabled: boolean;
  push_file_enabled: boolean;
}

// 今日指标
export interface TodayStats {
  todayCollected: number;
  todayDedup: number;
  todayCluster: number;
  todayReport: number;
}

// 运行趋势点
export interface TrendPoint {
  date: string;
  collected: number;
  dedup: number;
  cluster: number;
  report: number;
}

/* ===== 实时监控 Agent 状态 ===== */
export interface AgentStatusItem {
  id: string;
  name: string;
  description: string;
  status: 'idle' | 'running' | 'pending';
  lastRun: string | null;
}

export interface PipelineStage {
  stage: string;
  name: string;
  done: number;
}

export interface SystemResources {
  cpu: { percent: number; cores: number; load: number };
  memory: { usedMB: number; heapMB: number; totalMB: number };
  redis: { usedMB: number; keys: number; connected: boolean };
  database: { connections: number; docs: number; clusters: number; connected: boolean };
}

export interface AgentLogItem {
  time: string;
  level: 'info' | 'success' | 'error' | 'warn';
  taskType: string;
  status: string;
  message: string;
}

export interface AgentStatusPayload {
  agents: AgentStatusItem[];
  pipeline: { stages: PipelineStage[]; progress: number };
  resources: SystemResources;
  logs: AgentLogItem[];
  updatedAt: string;
}

// 系统健康状态（顶栏实时状态）
export interface SystemHealth {
  healthy: boolean;
  checks: { database: boolean; redis: boolean };
  counts: { documentCount: number; reportCount: number; briefCount: number; clusterCount: number };
  time: string;
}

/* ===== 多 Agent 定义 ===== */
export interface AgentDef {
  id: string
  key: string
  name: string
  description?: string
  type: string
  icon?: string
  model_id?: string | null
  is_enabled: boolean
  is_system?: boolean
  sort_order?: number
  config?: any
  created_at?: string
  updated_at?: string
  model?: { id: string; name: string; provider: string; model: string } | null
}

export interface AgentRuntime {
  id: string
  name: string
  type: string
  online: boolean
  status: string
  queue: number
  processed: number
  description?: string
  lastHeartbeat?: string
}

export interface AgentStatusResponse {
  agents: AgentRuntime[]
  counts: Record<string, number>
}

export type AgentDefInput = Partial<
  Pick<AgentDef,
    | 'key' | 'name' | 'description' | 'type' | 'icon' | 'model_id' | 'is_enabled' | 'sort_order' | 'config'
  >
>

/* ===== AI 模型配置管理 ===== */
export interface ModelConfig {
  id: string
  name: string
  provider: string
  model: string
  api_base?: string
  api_key?: string
  api_version?: string
  type?: string
  temperature?: number
  max_tokens?: number
  top_p?: number
  is_default?: boolean
  is_enabled?: boolean
  sort_order?: number
  extra?: any
  created_at?: string
  updated_at?: string
}

export type ModelConfigInput = Partial<
  Pick<ModelConfig,
    | 'name' | 'provider' | 'model' | 'api_base' | 'api_key' | 'api_version'
    | 'type' | 'temperature' | 'max_tokens' | 'top_p' | 'is_default' | 'is_enabled' | 'sort_order' | 'extra'
  >
>

/* ===== 实时行情 ===== */
export interface Quote {
  symbol: string
  code: string
  name: string
  market: 'A' | 'HK' | 'US'
  price: number
  prevClose: number
  open: number
  high: number
  low: number
  change: number
  changePct: number
  volume: number
  amount: number
  turnoverRate: number
  pe: number
  pb: number
  marketCap: number
  amplitude: number
  time: string
}

export interface QuoteKline {
  date: string
  open: number
  close: number
  high: number
  low: number
  volume: number
}

/* ===== 价格告警 ===== */
export interface PriceAlert {
  id: string
  symbol: string
  name?: string
  alert_type: 'price_up' | 'price_down' | 'pct_up' | 'pct_down'
  threshold: number
  is_enabled: boolean
  triggered_at?: string
  trigger_count: number
  notify_channel?: 'wecom' | 'log'
  notify_target?: string
  created_at?: string
  updated_at?: string
}
