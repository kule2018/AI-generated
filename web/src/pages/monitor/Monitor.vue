<!-- 实时监控 -->
<template>
  <div class="monitor fade-up">
    <div class="page-head">
      <div>
        <h1>实时监控</h1>
        <div class="subtitle">Agent 工作流管道视图 · 实时日志 · 系统资源指标</div>
      </div>
      <div class="head-actions">
        <button class="btn btn-ghost" @click="resetData">
          <el-icon><RefreshLeft /></el-icon> 重置
        </button>
        <button class="btn btn-primary" :disabled="collecting" @click="manualCollect">
          <el-icon><VideoPlay v-if="!collecting" /><Loading v-else /></el-icon>
          {{ collecting ? '采集中' : '手动采集' }}
        </button>
      </div>
    </div>

    <!-- 工作流管道 -->
    <div class="panel pipe-card">
      <div class="card-title">
        <span class="title-with-icon">
          <span class="title-ico"><el-icon><Operation /></el-icon></span>
          工作流管道视图
        </span>
      </div>
      <div class="pipe">
        <template v-for="(s, i) in pipeline" :key="s.key">
          <div class="stage" :class="s.status">
            <div class="stage-ico">
              <el-icon v-if="s.status === 'done'" class="done-ico"><Check /></el-icon>
              <el-icon v-else-if="s.status === 'running'" class="spin"><Loading /></el-icon>
              <el-icon v-else><Clock /></el-icon>
            </div>
            <div class="stage-name">{{ s.name }}</div>
          </div>
          <div v-if="i < pipeline.length - 1" class="pipe-line" :class="{ done: shouldLineDone(i) }"></div>
        </template>
      </div>
      <div class="progress-bar">
        <div class="progress-fill" :style="{ width: totalProgress + '%' }"></div>
      </div>
      <div class="progress-text">总进度 {{ totalProgress }}%</div>
    </div>

    <div class="grid-2">
      <!-- 左侧：Agent 状态 -->
      <div class="panel panel-pad agent-panel">
        <div class="card-title"><span>Agent 运行状态</span></div>
        <div class="agent-grid">
          <div v-for="a in agents" :key="a.name" class="agent-card" :class="a.status">
            <div class="agent-status-dot" :class="a.status"></div>
            <div class="agent-info">
              <div class="agent-name">{{ a.name }}</div>
              <div class="agent-task">{{ a.task }}</div>
            </div>
            <span class="agent-state" :class="a.status">{{ stateText(a.status) }}</span>
          </div>
        </div>
      </div>

      <!-- 右侧：实时日志 -->
      <div class="panel term-card">
        <div class="term-head">
          <div class="term-dots"><i></i><i></i><i></i></div>
          <span class="term-title">实时日志</span>
          <span class="term-refresh">自动刷新: {{ refresh }}s</span>
        </div>
        <div class="term-body" ref="logRef">
          <div v-for="(l, i) in logs" :key="i" class="log-line" :class="l.level">
            <span class="log-time">{{ l.time }}</span>
            <span class="log-tag">[{{ l.tag }}]</span>
            <span class="log-msg">{{ l.msg }}</span>
          </div>
          <div v-if="!logs.length" class="log-empty">暂无日志</div>
        </div>
      </div>
    </div>

    <!-- 系统资源指标 -->
    <div class="panel panel-pad metrics-panel">
      <div class="card-title"><span>系统资源指标</span></div>
      <div class="metrics-row">
        <div v-for="m in metrics" :key="m.key" class="metric-card">
          <div class="metric-name">{{ m.name }}</div>
          <div class="metric-value" :class="m.level">{{ m.value }}{{ m.unit }}</div>
          <div class="metric-bar">
            <div class="metric-fill" :class="m.level" :style="{ width: m.pct + '%' }"></div>
          </div>
        </div>
      </div>
    </div>

    <!-- 任务运行记录(真实 agent_tasks) -->
    <div class="panel panel-pad tasks-panel">
      <div class="card-title tasks-title">
        <span>任务运行记录(agent_tasks 实时数据)</span>
        <div class="tasks-actions">
          <button class="btn btn-ghost" @click="openCronConfig"><el-icon><Clock /></el-icon> 定时配置</button>
          <button class="btn btn-ghost" @click="loadTasks"><el-icon><RefreshLeft /></el-icon> 刷新</button>
        </div>
      </div>
      <table class="tasks-table">
        <thead>
          <tr>
            <th>任务类型</th><th>状态</th><th>进度</th><th>重试</th><th>开始时间</th><th>结束时间</th><th>结果</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="t in tasks" :key="t.id">
            <td><span class="mono">{{ t.task_type }}</span></td>
            <td><span class="task-status" :class="t.status">{{ t.status }}</span></td>
            <td>{{ t.progress }}%</td>
            <td>{{ t.retry_count }}</td>
            <td class="mono muted">{{ fmtDT(t.started_at) }}</td>
            <td class="mono muted">{{ fmtDT(t.finished_at) }}</td>
            <td class="mono muted task-result" :title="t.error || ''">{{ t.error ? '✗ ' + t.error.slice(0, 40) : (t.result ? '✓' : '-') }}</td>
          </tr>
        </tbody>
      </table>
      <div v-if="!tasks.length" class="tasks-empty">暂无任务记录(触发采集/聚类后自动生成)</div>
      <div class="tasks-cron">
        <b>定时任务:</b>
        <span>行情快照 每 5 分钟 · 行情日K 工作日 16:30 · 告警扫描 每 1 分钟 · 异动检测 每 5 分钟 · 简报生成 每日 08:00</span>
      </div>
    </div>

    <!-- 定时任务配置弹窗 -->
    <el-dialog v-model="cronVisible" title="定时任务配置(保存后立即生效)" width="520px" destroy-on-close>
      <el-form :model="cronForm" label-width="150px" label-position="left">
        <el-form-item label="行情快照采集间隔">
          <el-select v-model="cronForm.quote_snapshot_interval" style="width: 180px">
            <el-option label="1 分钟" :value="60" />
            <el-option label="5 分钟(默认)" :value="300" />
            <el-option label="15 分钟" :value="900" />
            <el-option label="30 分钟" :value="1800" />
            <el-option label="1 小时" :value="3600" />
          </el-select>
        </el-form-item>
        <el-form-item label="日K采集时刻(每日)">
          <el-time-select v-model="cronForm.quote_kline_time" start="09:00" step="00:30" end="23:00" style="width: 180px" placeholder="16:30" />
        </el-form-item>
        <el-form-item label="告警扫描间隔">
          <el-select v-model="cronForm.alert_check_interval" style="width: 180px">
            <el-option label="30 秒" :value="30" />
            <el-option label="1 分钟(默认)" :value="60" />
            <el-option label="5 分钟" :value="300" />
            <el-option label="15 分钟" :value="900" />
          </el-select>
        </el-form-item>
        <el-form-item label="异动扫描间隔">
          <el-select v-model="cronForm.anomaly_scan_interval" style="width: 180px">
            <el-option label="1 分钟" :value="60" />
            <el-option label="5 分钟(默认)" :value="300" />
            <el-option label="15 分钟" :value="900" />
          </el-select>
        </el-form-item>
        <el-form-item label="快照清理间隔">
          <el-select v-model="cronForm.cleanup_interval" style="width: 180px">
            <el-option label="每日(默认)" :value="86400" />
            <el-option label="每周" :value="604800" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="cronVisible = false">取消</el-button>
        <el-button type="primary" :loading="savingCron" @click="saveCron">保存并生效</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, nextTick } from 'vue'
import {
  Cpu, CopyDocument, Connection, Memo, Check, Promotion, Search, Loading, Clock,
  RefreshLeft, VideoPlay, Operation,
} from '@element-plus/icons-vue'
import { getAgentsStatus, getAgentTasks, triggerCollect } from '@/api/modules/monitor'
import { getCronConfig, saveCronConfig } from '@/api/modules/quotes'
import type { AgentStatusPayload, AgentTask } from '@/types'

const AGENT_ICON: Record<string, any> = {
  collect: Search,
  dedup: CopyDocument,
  cluster: Connection,
  generate_report: Memo,
  review: Check,
  dispatch: Promotion,
}
const AGENT_DESC: Record<string, string> = {
  collect: '采集新闻源',
  dedup: '去重与清洗',
  cluster: '主题聚类',
  generate_report: '研报生成',
  review: '内容审核',
  dispatch: '简报推送',
}

// 参考图 8 个阶段，后端只返回 6 个真实阶段，预处理/组装为前端虚拟阶段
const PIPE_ORDER = ['collect', 'preprocess', 'dedup', 'cluster', 'summary', 'review', 'assemble', 'push']
const PIPE_NAME: Record<string, string> = {
  collect: '采集',
  preprocess: '预处理',
  dedup: '去重',
  cluster: '聚类',
  summary: '摘要',
  review: '审核',
  assemble: '组装',
  push: '推送',
}
const PIPE_ICON: Record<string, any> = {
  collect: Search,
  preprocess: Cpu,
  dedup: CopyDocument,
  cluster: Connection,
  summary: Memo,
  review: Check,
  assemble: Cpu,
  push: Promotion,
}

const refresh = ref(5)
const auto = ref(true)
let timer: any = null

const pipeline = ref<{ key: string; name: string; icon: any; status: 'running' | 'done' | 'pending' }[]>(
  PIPE_ORDER.map((k) => ({ key: k, name: PIPE_NAME[k], icon: PIPE_ICON[k], status: 'pending' as const })),
)

const agents = ref<{ name: string; task: string; status: 'running' | 'idle' | 'offline' | 'pending' }[]>([])
const logs = ref<{ time: string; tag: string; level: string; msg: string }[]>([])
const logRef = ref<HTMLElement | null>(null)

const metrics = ref([
  { key: 'cpu', name: 'CPU 使用率', value: 0, unit: '%', pct: 0, level: 'ok' },
  { key: 'mem', name: '内存使用', value: 0, unit: '', pct: 0, level: 'ok' },
  { key: 'redis', name: 'Redis 缓存', value: 0, unit: '', pct: 0, level: 'ok' },
  { key: 'db', name: '数据库连接', value: 0, unit: '', pct: 0, level: 'ok' },
])

const totalProgress = ref(0)
const collecting = ref(false)

/* 任务运行记录(agent_tasks) */
const tasks = ref<AgentTask[]>([])
async function loadTasks() {
  try {
    const res = await getAgentTasks({ page: 1, limit: 20 })
    tasks.value = res.data?.data ?? res.data ?? []
  } catch {
    /* 后端不可用时静默 */
  }
}
function fmtDT(s?: string) {
  if (!s) return '-'
  const d = new Date(s)
  if (isNaN(d.getTime())) return s
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

/* 定时任务配置 */
const cronVisible = ref(false)
const savingCron = ref(false)
const cronForm = ref({
  quote_snapshot_interval: 300,
  quote_kline_time: '16:30',
  alert_check_interval: 60,
  anomaly_scan_interval: 300,
  cleanup_interval: 86400,
})

async function openCronConfig() {
  cronVisible.value = true
  try {
    const res = await getCronConfig()
    const d = res.data ?? {}
    cronForm.value = {
      quote_snapshot_interval: Number(d.quote_snapshot_interval ?? 300),
      quote_kline_time: String(d.quote_kline_time ?? '16:30'),
      alert_check_interval: Number(d.alert_check_interval ?? 60),
      anomaly_scan_interval: Number(d.anomaly_scan_interval ?? 300),
      cleanup_interval: Number(d.cleanup_interval ?? 86400),
    }
  } catch {
    /* 后端不可用时保持默认 */
  }
}

async function saveCron() {
  savingCron.value = true
  try {
    await saveCronConfig({ ...cronForm.value })
    cronVisible.value = false
    pushLog('SYSTEM', 'success', '定时任务配置已保存并生效')
  } catch (e: any) {
    pushLog('SYSTEM', 'error', '定时配置保存失败: ' + (e?.message || ''))
  } finally {
    savingCron.value = false
  }
}

function stateText(s: string) {
  return s === 'running' ? 'Running' : s === 'idle' ? 'Idle' : s === 'pending' ? 'Pending' : 'Offline'
}

function shouldLineDone(index: number) {
  const cur = pipeline.value[index]
  const next = pipeline.value[index + 1]
  return cur && next && cur.status !== 'pending' && next.status !== 'pending'
}

function pushLog(tag: string, level: string, msg: string) {
  const now = new Date()
  const t = now.toLocaleTimeString('zh-CN', { hour12: false }) + '.' + String(now.getMilliseconds()).padStart(3, '0')
  logs.value.push({ time: t, tag, level, msg })
  if (logs.value.length > 200) logs.value.shift()
  nextTick(() => {
    if (logRef.value) logRef.value.scrollTop = logRef.value.scrollHeight
  })
}

async function manualCollect() {
  collecting.value = true
  try {
    await triggerCollect()
    pushLog('SYSTEM', 'success', '手动采集任务已触发')
    await tick()
  } catch (e: any) {
    pushLog('SYSTEM', 'error', '手动采集失败：' + (e?.message || String(e)))
  } finally {
    setTimeout(() => { collecting.value = false }, 1000)
  }
}

function resetData() {
  logs.value = []
  pushLog('SYSTEM', 'info', '监控数据已重置')
  tick()
}

async function tick() {
  try {
    const payload: AgentStatusPayload = (await getAgentsStatus()).data

    // Agent 卡片
    const statusMap = new Map(payload.agents.map((a) => [a.id, a.status]))
    agents.value = [
      { name: 'CollectorAgent', task: AGENT_DESC.collect, status: (statusMap.get('collect') ?? 'idle') as any },
      { name: 'DedupAgent', task: AGENT_DESC.dedup, status: (statusMap.get('dedup') ?? 'idle') as any },
      { name: 'ClusterAgent', task: AGENT_DESC.cluster, status: (statusMap.get('cluster') ?? 'idle') as any },
      { name: 'ResearchAgent', task: AGENT_DESC.generate_report, status: (statusMap.get('generate_report') ?? 'idle') as any },
      { name: 'ReviewAgent', task: AGENT_DESC.review, status: (statusMap.get('review') ?? 'idle') as any },
      { name: 'DispatchAgent', task: AGENT_DESC.dispatch, status: (statusMap.get('dispatch') ?? 'idle') as any },
    ]

    // 管道进度：根据后端 6 阶段 + 虚拟阶段推导 8 阶段
    const stageMap = new Map(payload.pipeline.stages.map((s) => [s.stage, s]))
    const getStatus = (k: string): 'running' | 'done' | 'pending' => {
      if (k === 'preprocess') {
        const collect = stageMap.get('collect')
        if ((collect?.done ?? 0) > 0) return 'done'
        return 'pending'
      }
      if (k === 'assemble') {
        const review = stageMap.get('review')
        if ((review?.done ?? 0) > 0) return 'done'
        return 'pending'
      }
      const st = stageMap.get(k)
      if (!st) return 'pending'
      if ((st.done ?? 0) > 0) return 'done'
      return 'pending'
    }
    pipeline.value = PIPE_ORDER.map((k) => ({
      key: k,
      name: PIPE_NAME[k],
      icon: PIPE_ICON[k],
      status: getStatus(k),
    }))
    totalProgress.value = payload.pipeline.progress ?? 0

    // 系统资源
    const r = payload.resources
    const cpu = metrics.value.find((x) => x.key === 'cpu')!
    cpu.value = r.cpu.percent
    cpu.unit = '%'
    cpu.pct = r.cpu.percent
    cpu.level = cpu.pct > 85 ? 'high' : cpu.pct > 65 ? 'mid' : 'ok'

    const mem = metrics.value.find((x) => x.key === 'mem')!
    const totalMB = r.memory.totalMB || 1
    mem.value = Number((r.memory.usedMB / 1024).toFixed(1))
    mem.unit = `/${Number((totalMB / 1024).toFixed(1))} GB`
    mem.pct = Math.min(100, (r.memory.usedMB / totalMB) * 100)
    mem.level = mem.pct > 85 ? 'high' : mem.pct > 65 ? 'mid' : 'ok'

    const redis = metrics.value.find((x) => x.key === 'redis')!
    redis.value = r.redis.usedMB
    redis.unit = ' MB'
    redis.pct = Math.min(100, (r.redis.usedMB / 100) * 100)
    redis.level = redis.pct > 85 ? 'high' : redis.pct > 65 ? 'mid' : 'ok'

    const db = metrics.value.find((x) => x.key === 'db')!
    db.value = Number((r.database.connections / 1024).toFixed(1))
    db.unit = ' GB'
    db.pct = Math.min(100, (r.database.connections / 10) * 100)
    db.level = db.pct > 85 ? 'high' : db.pct > 65 ? 'mid' : 'ok'

    // 日志
    logs.value = payload.logs.slice(0, 60).map((l) => ({
      time: new Date(l.time).toLocaleTimeString('zh-CN', { hour12: false }),
      tag: (l.taskType || 'SYSTEM').toUpperCase(),
      level: l.level,
      msg: l.message,
    }))
  } catch (e) {
    pushLog('SYSTEM', 'error', '获取监控数据失败：' + (e instanceof Error ? e.message : String(e)))
  }
}

function toggleAuto() {
  auto.value = !auto.value
  if (auto.value) start()
  else stop()
}
function start() { stop(); timer = setInterval(tick, refresh.value * 1000) }
function stop() { if (timer) { clearInterval(timer); timer = null } }

onMounted(() => {
  pushLog('SYSTEM', 'info', '监控已启动')
  tick()
  start()
  loadTasks()
})
onUnmounted(stop)
</script>

<style scoped>
.head-actions { display: flex; gap: 10px; align-items: center; }
.btn { display: inline-flex; align-items: center; gap: 5px; padding: 8px 16px; border-radius: 8px; border: 1px solid var(--c-border); background: #fff; color: var(--c-text); font-size: 13px; cursor: pointer; transition: all .2s; }
.btn:hover { border-color: var(--c-primary); color: var(--c-primary); }
.btn-primary { background: var(--c-primary); color: #fff; border-color: var(--c-primary); }
.btn-primary:hover { background: var(--c-primary-dark); color: #fff; }
.btn-primary:disabled { opacity: .7; cursor: not-allowed; }
.btn-ghost { background: var(--c-bg); }

.title-with-icon { display: inline-flex; align-items: center; gap: 8px; }
.title-ico { width: 22px; height: 22px; border-radius: 6px; background: #dbeafe; color: var(--c-primary); display: grid; place-items: center; font-size: 13px; }

.pipe-card { margin-bottom: 18px; padding: 18px 22px; }
.pipe { display: flex; align-items: center; gap: 0; margin: 18px 0 14px; }
.stage { display: flex; flex-direction: column; align-items: center; gap: 8px; width: 100px; }
.stage-ico {
  width: 54px; height: 54px; border-radius: 16px; display: grid; place-items: center;
  font-size: 22px; background: #f1f5f9; color: #94a3b8; transition: all .2s;
}
.stage.done .stage-ico { background: #dcfce7; color: #16a34a; }
.stage.running .stage-ico { background: #dbeafe; color: var(--c-primary); }
.stage-name { font-size: 13px; font-weight: 500; color: var(--c-text-2); }
.stage.done .stage-name { color: var(--c-text); }
.stage.running .stage-name { color: var(--c-primary); }
.pipe-line { flex: 1; height: 3px; min-width: 20px; background: #e2e8f0; border-radius: 2px; margin: 0 2px 24px; }
.pipe-line.done { background: #16a34a; }

.progress-bar { height: 8px; background: #e2e8f0; border-radius: 4px; overflow: hidden; }
.progress-fill { height: 100%; background: linear-gradient(90deg, #3b82f6, #10b981); border-radius: 4px; transition: width .5s ease; }
.progress-text { text-align: center; font-size: 12px; color: var(--c-text-3); margin-top: 8px; }

.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; align-items: stretch; margin-bottom: 18px; }

.agent-panel { padding: 18px; }
.agent-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.agent-card { display: flex; align-items: center; gap: 10px; padding: 14px; border: 1px solid var(--c-border); border-radius: 12px; background: #fff; }
.agent-card.running { background: #f0fdf4; border-color: #bbf7d0; }
.agent-card.pending { background: #fffbeb; border-color: #fde68a; }
.agent-card.idle { background: #f8fafc; }
.agent-status-dot { width: 8px; height: 8px; border-radius: 50%; background: #cbd5e1; flex-shrink: 0; }
.agent-status-dot.running { background: #10b981; box-shadow: 0 0 0 3px rgba(16,185,129,.25); }
.agent-status-dot.idle { background: #94a3b8; }
.agent-status-dot.pending { background: #f59e0b; }
.agent-info { flex: 1; min-width: 0; }
.agent-name { font-size: 13px; font-weight: 600; color: var(--c-text); }
.agent-task { font-size: 12px; color: var(--c-text-3); margin-top: 2px; }
.agent-state { font-size: 11px; padding: 2px 8px; border-radius: 6px; flex-shrink: 0; text-transform: capitalize; }
.agent-state.running { background: #d6f5e8; color: #059669; }
.agent-state.idle { background: #eef1f5; color: #64748b; }
.agent-state.pending { background: #fef3c7; color: #b45309; }

.term-card { overflow: hidden; display: flex; flex-direction: column; }
.term-head { display: flex; align-items: center; gap: 10px; padding: 10px 14px; background: #0f172a; }
.term-dots { display: flex; gap: 6px; }
.term-dots i { width: 11px; height: 11px; border-radius: 50%; background: #475569; }
.term-dots i:nth-child(1) { background: #ef4444; }
.term-dots i:nth-child(2) { background: #f59e0b; }
.term-dots i:nth-child(3) { background: #10b981; }
.term-title { color: #cbd5e1; font-size: 13px; flex: 1; }
.term-refresh { color: #64748b; font-size: 11px; }
.term-body { background: #0f172a; flex: 1; min-height: 240px; overflow-y: auto; padding: 12px 14px; font-family: 'SFMono-Regular', Consolas, Menlo, monospace; font-size: 12px; line-height: 1.7; }
.log-line { display: flex; gap: 8px; }
.log-time { color: #64748b; flex-shrink: 0; }
.log-tag { color: #38bdf8; flex-shrink: 0; }
.log-msg { color: #e2e8f0; }
.log-line.success .log-msg { color: #4ade80; }
.log-line.warn .log-msg { color: #fbbf24; }
.log-line.error .log-msg { color: #f87171; }
.log-empty { color: #64748b; text-align: center; padding: 40px 0; }

.metrics-panel { padding: 18px; }
.metrics-row { display: grid; grid-template-columns: repeat(4, 1fr); gap: 18px; }
.metric-card { background: #fff; border: 1px solid var(--c-border); border-radius: 12px; padding: 16px; }
.metric-name { font-size: 13px; color: var(--c-text-2); margin-bottom: 8px; }
.metric-value { font-size: 20px; font-weight: 700; color: var(--c-text); margin-bottom: 10px; }
.metric-value.mid { color: var(--c-warning); }
.metric-value.high { color: var(--c-danger); }
.metric-bar { height: 6px; background: #e2e8f0; border-radius: 3px; overflow: hidden; }
.metric-fill { height: 100%; border-radius: 3px; transition: width .4s ease; }
.metric-fill.ok { background: var(--c-primary); }
.metric-fill.mid { background: var(--c-warning); }
.metric-fill.high { background: var(--c-danger); }
.metric-card:nth-child(3) .metric-fill.ok { background: #f59e0b; }
.metric-card:nth-child(4) .metric-fill.ok { background: #8b5cf6; }

@keyframes spin { to { transform: rotate(360deg); } }
.spin { animation: spin 1.2s linear infinite; }

/* 任务运行记录 */
.tasks-panel { margin-top: 18px; }
.tasks-title { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
.tasks-actions { display: flex; gap: 8px; }
.tasks-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.tasks-table th, .tasks-table td { padding: 8px 10px; text-align: left; border-bottom: 1px solid var(--c-border); }
.tasks-table th { color: var(--c-text-2); font-weight: 600; background: #f8fafc; }
.task-status { display: inline-block; padding: 1px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; }
.task-status.queued { background: #eef1f5; color: #64748b; }
.task-status.running { background: #fdeccb; color: #c2740a; }
.task-status.completed { background: #d6f5e8; color: #059669; }
.task-status.failed { background: #fde2e2; color: #dc2626; }
.task-result { max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tasks-empty { text-align: center; color: var(--c-text-3); padding: 20px 0; }
.tasks-cron { margin-top: 12px; font-size: 12px; color: var(--c-text-3); }

@media (max-width: 1080px) {
  .grid-2 { grid-template-columns: 1fr; }
  .metrics-row { grid-template-columns: 1fr 1fr; }
  .pipe { justify-content: center; }
}
</style>
