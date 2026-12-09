<!-- 多 Agent 编排 -->
<template>
  <div class="agents fade-up">
    <div class="page-head">
      <div>
        <h1>Agent 编排</h1>
        <div class="subtitle">查看运行时 Agent 状态，管理多 Agent 定义、启停与模型绑定</div>
      </div>
      <button class="btn btn-primary" @click="openCreate">
        <el-icon><Plus /></el-icon> 新建 Agent
      </button>
    </div>

    <section v-loading="loading" class="panel panel-pad">
      <div class="card-title"><span>运行时 Agent</span>
        <button class="btn btn-ghost btn-sm" @click="loadRuntime"><el-icon><Refresh /></el-icon> 刷新</button>
      </div>
      <div class="runtime-grid">
        <div v-for="a in runtime" :key="a.id" class="runtime-card">
          <span class="status-dot" :class="a.online ? 'on' : 'off'"></span>
          <div class="runtime-name">{{ a.name }}</div>
          <div class="runtime-meta">队列 {{ a.queue }} · 已处理 {{ a.processed }}</div>
        </div>
        <div v-if="!runtime.length" class="empty">暂无运行时数据</div>
      </div>
    </section>

    <section class="panel panel-pad">
      <div class="card-title"><span>Agent 定义</span>
        <button class="btn btn-ghost btn-sm" @click="loadDefs"><el-icon><Refresh /></el-icon> 刷新</button>
      </div>
      <div class="agent-grid">
        <div v-for="d in defs" :key="d.id" class="agent-card">
          <div class="agent-card-head">
            <div class="agent-icon"><el-icon><component :is="iconOf(d.icon)" /></el-icon></div>
            <div class="agent-head-text">
              <div class="agent-name">{{ d.name }}</div>
              <div class="agent-type">{{ typeLabel(d.type) }}</div>
            </div>
            <el-switch v-model="d.is_enabled" @change="() => toggle(d)" />
          </div>
          <div class="agent-desc">{{ d.description || '—' }}</div>
          <div class="agent-foot">
            <div class="agent-model">
              <span class="tag">模型</span>
              {{ d.model ? `${d.model.name}（${d.model.provider}）` : '默认模型' }}
            </div>
            <div class="agent-actions">
              <el-button text size="small" @click="openEdit(d)"><el-icon><Edit /></el-icon> 编辑</el-button>
              <el-button text type="danger" size="small" :disabled="d.is_system" @click="remove(d)">
                <el-icon><Delete /></el-icon>
              </el-button>
            </div>
          </div>
        </div>
        <div v-if="!defs.length" class="empty">暂无 Agent 定义</div>
      </div>
    </section>

    <!-- 编辑 / 新建对话框 -->
    <el-dialog v-model="dialog" :title="editing ? '编辑 Agent' : '新建 Agent'" width="520px">
      <div class="form-grid">
        <div class="form-row">
          <label>名称</label>
          <input v-model="form.name" placeholder="如：审核 Agent" />
        </div>
        <div class="form-row">
          <label>业务键 Key</label>
          <input v-model="form.key" :disabled="editing" placeholder="如：review（唯一）" />
        </div>
        <div class="form-row">
          <label>分类</label>
          <select v-model="form.type">
            <option value="collect">采集</option>
            <option value="process">处理</option>
            <option value="generate">生成</option>
            <option value="review">审核</option>
            <option value="dispatch">分发</option>
            <option value="custom">自定义</option>
          </select>
        </div>
        <div class="form-row">
          <label>图标</label>
          <input v-model="form.icon" placeholder="Element Plus 图标名，如 EditPen" />
        </div>
        <div class="form-row">
          <label>绑定模型</label>
          <select v-model="form.model_id">
            <option :value="null">使用默认模型</option>
            <option v-for="m in models" :key="m.id" :value="m.id">{{ m.name }}（{{ m.provider }}）</option>
          </select>
        </div>
        <div class="form-row col-2">
          <label>描述</label>
          <textarea v-model="form.description" rows="2" placeholder="Agent 职责说明"></textarea>
        </div>
        <div class="form-row">
          <label>启用</label>
          <el-switch v-model="form.is_enabled" />
        </div>
      </div>
      <template #footer>
        <el-button @click="dialog = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, Refresh, Edit, Delete } from '@element-plus/icons-vue'
import { getAgentStatus, getAgentDefs, createAgentDef, updateAgentDef, deleteAgentDef } from '@/api/modules/agents'
import { getModelConfigs } from '@/api/modules/model-config'
import type { AgentDef, AgentRuntime, ModelConfig, AgentDefInput } from '@/types'

const loading = ref(false)
const runtime = ref<AgentRuntime[]>([])
const defs = ref<AgentDef[]>([])
const models = ref<ModelConfig[]>([])

const TYPE_LABEL: Record<string, string> = {
  collect: '采集', process: '处理', generate: '生成', review: '审核', dispatch: '分发', custom: '自定义',
}

function typeLabel(t: string) {
  return TYPE_LABEL[t] || '自定义'
}

function iconOf(name?: string) {
  // 安全兜底：未知图标回退到 CPU
  const map: Record<string, any> = {
    Download: 'Download', Document: 'Document', DataAnalysis: 'DataAnalysis',
    EditPen: 'EditPen', Stamp: 'Stamp', Promotion: 'Promotion',
  }
  return map[name || ''] ? name : 'Cpu'
}

async function loadRuntime() {
  try {
    const res = await getAgentStatus()
    runtime.value = res.data?.agents ?? []
  } catch (e) {
    runtime.value = []
  }
}

async function loadDefs() {
  loading.value = true
  try {
    const res = await getAgentDefs()
    defs.value = res.data ?? []
  } finally {
    loading.value = false
  }
}

async function loadModels() {
  const res = await getModelConfigs()
  models.value = res.data ?? []
}

async function toggle(d: AgentDef) {
  await updateAgentDef(d.id, { is_enabled: d.is_enabled })
  ElMessage.success('状态已更新')
}

async function remove(d: AgentDef) {
  await ElMessageBox.confirm(`确认删除 Agent「${d.name}」？`, '提示', { type: 'warning' })
  await deleteAgentDef(d.id)
  ElMessage.success('已删除')
  loadDefs()
}

/* ---- 对话框 ---- */
const dialog = ref(false)
const editing = ref(false)
const saving = ref(false)
const editingId = ref<string | null>(null)
const form = ref<AgentDefInput & { key?: string }>({
  key: '', name: '', description: '', type: 'custom', icon: '', model_id: null, is_enabled: true,
})

function resetForm() {
  form.value = { key: '', name: '', description: '', type: 'custom', icon: '', model_id: null, is_enabled: true }
}

function openCreate() {
  resetForm()
  editing.value = false
  editingId.value = null
  dialog.value = true
}

function openEdit(d: AgentDef) {
  form.value = {
    key: d.key, name: d.name, description: d.description, type: d.type,
    icon: d.icon, model_id: d.model_id ?? null, is_enabled: d.is_enabled,
  }
  editing.value = true
  editingId.value = d.id
  dialog.value = true
}

async function save() {
  if (!form.value.name || !form.value.key) {
    ElMessage.warning('请填写名称与 Key')
    return
  }
  saving.value = true
  try {
    const payload: AgentDefInput = { ...form.value }
    if (editing.value && editingId.value) {
      await updateAgentDef(editingId.value, payload)
    } else {
      await createAgentDef(payload)
    }
    ElMessage.success('已保存')
    dialog.value = false
    loadDefs()
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  loadRuntime()
  loadDefs()
  loadModels()
})
</script>

<style scoped>
.runtime-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 12px;
  margin-top: 12px;
}
.runtime-card {
  position: relative;
  padding: 14px 16px;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-sm);
  background: var(--c-primary-soft);
}
.runtime-card .status-dot { position: absolute; top: 14px; right: 14px; }
.runtime-name { font-weight: 600; margin-bottom: 4px; }
.runtime-meta { font-size: 12px; color: var(--c-text-2); }

.agent-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 14px;
  margin-top: 12px;
}
.agent-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-sm);
  background: #fff;
  transition: box-shadow .2s, transform .2s;
}
.agent-card:hover { box-shadow: var(--shadow-hover); transform: translateY(-2px); }
.agent-card-head { display: flex; align-items: center; gap: 10px; }
.agent-icon {
  width: 38px; height: 38px; flex-shrink: 0;
  display: grid; place-items: center;
  border-radius: 9px;
  background: var(--c-primary-soft);
  color: var(--c-primary);
  font-size: 18px;
}
.agent-head-text { flex: 1; }
.agent-name { font-weight: 600; }
.agent-type { font-size: 12px; color: var(--c-text-2); }
.agent-desc { font-size: 13px; color: var(--c-text-2); min-height: 20px; }
.agent-foot { display: flex; align-items: center; justify-content: space-between; }
.agent-model { font-size: 12px; color: var(--c-text-2); display: flex; align-items: center; gap: 6px; }
.agent-model .tag {
  background: var(--c-bg); border-radius: 5px; padding: 1px 6px; font-size: 11px; color: var(--c-primary);
}
.agent-actions :deep(.el-button) { padding: 0 6px; }

/* 表单 */
.form-grid { display: grid; gap: 14px; }
.form-row { display: grid; grid-template-columns: 80px 1fr; align-items: center; gap: 10px; }
.form-row.col-2 { grid-template-columns: 80px 1fr; }
.form-row label { font-size: 13px; color: var(--c-text-2); }
.form-row input, .form-row select, .form-row textarea {
  width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--c-border);
  border-radius: 8px;
  font-size: 13px;
  outline: none;
  background: #fff;
  color: var(--c-text);
}
.form-row input:focus, .form-row select:focus, .form-row textarea:focus {
  border-color: var(--c-primary);
}
.form-row textarea { resize: vertical; }
</style>
