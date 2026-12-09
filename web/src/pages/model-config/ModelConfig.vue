<!-- AI 模型配置管理 -->
<template>
  <div class="model-cfg fade-up">
    <div class="page-head">
      <div>
        <h1>模型配置管理</h1>
        <div class="subtitle">管理多家供应商的 AI 模型，按类型分配并设为默认</div>
      </div>
      <button class="btn btn-primary" @click="openCreate">
        <el-icon><Plus /></el-icon> 新增模型
      </button>
    </div>

    <section v-loading="loading" class="panel panel-pad">
      <div class="toolbar">
        <div class="filters">
          <button v-for="t in typeFilters" :key="t.value"
                  class="chip" :class="{ active: filterType === t.value }" @click="filterType = t.value">
            {{ t.label }}
          </button>
        </div>
        <el-input v-model="kw" placeholder="搜索名称 / 模型" clearable class="kw" />
      </div>

      <div class="model-list">
        <div v-for="m in filtered" :key="m.id" class="model-card" :class="{ disabled: !m.is_enabled }">
          <div class="model-main">
            <div class="model-top">
              <div class="model-name">
                {{ m.name }}
                <span v-if="m.is_default" class="badge-default">默认</span>
              </div>
              <span class="status-dot" :class="m.is_enabled ? 'on' : 'off'"></span>
            </div>
            <div class="model-sub">
              <span class="provider">{{ providerLabel(m.provider) }}</span>
              <span class="dot-sep">·</span>
              <span class="model-name-text">{{ m.model }}</span>
              <span v-if="m.type" class="tag-type">{{ typeLabel(m.type) }}</span>
            </div>
            <div class="model-params" v-if="m.type !== 'embedding'">
              temp {{ m.temperature ?? 0.7 }} · max_tokens {{ m.max_tokens ?? 2048 }} · top_p {{ m.top_p ?? 1 }}
            </div>
            <div class="model-base" v-if="m.api_base">{{ m.api_base }}</div>
          </div>
          <div class="model-actions">
            <el-button text size="small" @click="test(m)"><el-icon><Link /></el-icon> 测试</el-button>
            <el-button text size="small" :disabled="m.is_default" @click="setDefault(m)"><el-icon><Star /></el-icon> 默认</el-button>
            <el-button text size="small" @click="openEdit(m)"><el-icon><Edit /></el-icon> 编辑</el-button>
            <el-button text type="danger" size="small" @click="remove(m)"><el-icon><Delete /></el-icon></el-button>
          </div>
        </div>
        <div v-if="!filtered.length" class="empty">暂无模型配置</div>
      </div>
    </section>

    <el-dialog v-model="dialog" :title="editing ? '编辑模型配置' : '新增模型配置'" width="560px">
      <div class="form-grid">
        <div class="form-row"><label>名称</label><input v-model="form.name" placeholder="如：GPT-4o 默认" /></div>
        <div class="form-row">
          <label>供应商</label>
          <select v-model="form.provider">
            <option value="openai">OpenAI</option>
            <option value="azure">Azure OpenAI</option>
            <option value="deepseek">DeepSeek</option>
            <option value="qwen">通义千问</option>
            <option value="ollama">Ollama</option>
            <option value="custom">自定义</option>
          </select>
        </div>
        <div class="form-row"><label>模型名</label><input v-model="form.model" placeholder="如：gpt-4o" /></div>
        <div class="form-row"><label>API 地址</label><input v-model="form.api_base" placeholder="https://..." /></div>
        <div class="form-row"><label>API Key</label><input v-model="form.api_key" type="password" placeholder="sk-..." /></div>
        <div class="form-row"><label>API 版本</label><input v-model="form.api_version" placeholder="可选" /></div>
        <div class="form-row">
          <label>类型</label>
          <select v-model="form.type">
            <option value="chat">对话</option>
            <option value="embedding">向量</option>
            <option value="rerank">重排</option>
            <option value="vision">视觉</option>
          </select>
        </div>
        <div class="form-row" v-if="form.type !== 'embedding'">
          <label>温度</label><input v-model.number="form.temperature" type="number" step="0.1" min="0" max="2" />
        </div>
        <div class="form-row" v-if="form.type !== 'embedding'">
          <label>最大 Token</label><input v-model.number="form.max_tokens" type="number" min="1" />
        </div>
        <div class="form-row" v-if="form.type !== 'embedding'">
          <label>Top P</label><input v-model.number="form.top_p" type="number" step="0.1" min="0" max="1" />
        </div>
        <div class="form-row inline">
          <label>设为默认</label><el-switch v-model="form.is_default" />
          <label>启用</label><el-switch v-model="form.is_enabled" />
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
import { ref, computed, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, Edit, Delete, Link, Star } from '@element-plus/icons-vue'
import { getModelConfigs, createModelConfig, updateModelConfig, deleteModelConfig, setDefaultModelConfig, testModelConfig } from '@/api/modules/model-config'
import type { ModelConfig, ModelConfigInput } from '@/types'

const loading = ref(false)
const list = ref<ModelConfig[]>([])
const filterType = ref<string>('all')
const kw = ref('')

const typeFilters = [
  { value: 'all', label: '全部' },
  { value: 'chat', label: '对话' },
  { value: 'embedding', label: '向量' },
  { value: 'rerank', label: '重排' },
  { value: 'vision', label: '视觉' },
]

const TYPE_LABEL: Record<string, string> = { chat: '对话', embedding: '向量', rerank: '重排', vision: '视觉' }
const PROVIDER_LABEL: Record<string, string> = {
  openai: 'OpenAI', azure: 'Azure', deepseek: 'DeepSeek', qwen: '通义千问', ollama: 'Ollama', custom: '自定义',
}
function typeLabel(t: string) { return TYPE_LABEL[t] || t }
function providerLabel(p: string) { return PROVIDER_LABEL[p] || p }

const filtered = computed(() =>
  list.value.filter((m) => {
    const okType = filterType.value === 'all' || m.type === filterType.value
    const k = kw.value.trim().toLowerCase()
    const okKw = !k || m.name.toLowerCase().includes(k) || m.model.toLowerCase().includes(k)
    return okType && okKw
  })
)

async function load() {
  loading.value = true
  try {
    const res = await getModelConfigs()
    list.value = res.data ?? []
  } finally {
    loading.value = false
  }
}

async function setDefault(m: ModelConfig) {
  await setDefaultModelConfig(m.id)
  ElMessage.success(`已将「${m.name}」设为默认`)
  load()
}

async function test(m: ModelConfig) {
  const res = await testModelConfig({ provider: m.provider, model: m.model, api_base: m.api_base, type: m.type })
  if (res.data?.ok) ElMessage.success(res.data.message || '测试通过')
  else ElMessage.warning('测试未通过')
}

async function remove(m: ModelConfig) {
  await ElMessageBox.confirm(`确认删除「${m.name}」？`, '提示', { type: 'warning' })
  await deleteModelConfig(m.id)
  ElMessage.success('已删除')
  load()
}

/* ---- 对话框 ---- */
const dialog = ref(false)
const editing = ref(false)
const saving = ref(false)
const editingId = ref<string | null>(null)
const form = ref<ModelConfigInput>({
  name: '', provider: 'openai', model: '', api_base: '', api_key: '', api_version: '',
  type: 'chat', temperature: 0.7, max_tokens: 2048, top_p: 1, is_default: false, is_enabled: true,
})

function resetForm() {
  form.value = {
    name: '', provider: 'openai', model: '', api_base: '', api_key: '', api_version: '',
    type: 'chat', temperature: 0.7, max_tokens: 2048, top_p: 1, is_default: false, is_enabled: true,
  }
}
function openCreate() { resetForm(); editing.value = false; editingId.value = null; dialog.value = true }
function openEdit(m: ModelConfig) {
  form.value = {
    name: m.name, provider: m.provider, model: m.model, api_base: m.api_base, api_key: m.api_key,
    api_version: m.api_version, type: m.type, temperature: m.temperature, max_tokens: m.max_tokens,
    top_p: m.top_p, is_default: !!m.is_default, is_enabled: !!m.is_enabled,
  }
  editing.value = true; editingId.value = m.id; dialog.value = true
}

async function save() {
  if (!form.value.name || !form.value.model) { ElMessage.warning('请填写名称与模型名'); return }
  saving.value = true
  try {
    const payload: ModelConfigInput = { ...form.value }
    if (editing.value && editingId.value) await updateModelConfig(editingId.value, payload)
    else await createModelConfig(payload)
    ElMessage.success('已保存')
    dialog.value = false
    load()
  } finally {
    saving.value = false
  }
}

onMounted(load)
</script>

<style scoped>
.toolbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 14px; flex-wrap: wrap; }
.filters { display: flex; gap: 8px; flex-wrap: wrap; }
.chip {
  border: 1px solid var(--c-border);
  background: #fff;
  padding: 5px 12px;
  border-radius: 999px;
  font-size: 13px;
  color: var(--c-text-2);
  cursor: pointer;
  transition: all .2s;
}
.chip.active { background: var(--c-primary); color: #fff; border-color: var(--c-primary); }
.kw { width: 220px; }

.model-list { display: grid; gap: 12px; }
.model-card {
  display: flex; align-items: center; justify-content: space-between;
  padding: 14px 18px;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-sm);
  background: #fff;
  transition: box-shadow .2s, transform .2s;
}
.model-card:hover { box-shadow: var(--shadow-hover); transform: translateY(-1px); }
.model-card.disabled { opacity: .6; }
.model-main { flex: 1; min-width: 0; }
.model-top { display: flex; align-items: center; gap: 8px; }
.model-name { font-weight: 600; display: flex; align-items: center; gap: 8px; }
.badge-default {
  background: var(--c-success); color: #fff; font-size: 11px;
  padding: 1px 7px; border-radius: 5px;
}
.model-sub { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--c-text-2); margin-top: 4px; flex-wrap: wrap; }
.provider { color: var(--c-primary); font-weight: 600; }
.dot-sep { color: var(--c-text-3); }
.tag-type { background: var(--c-bg); border-radius: 5px; padding: 1px 6px; font-size: 11px; color: var(--c-text-2); }
.model-params { font-size: 12px; color: var(--c-text-3); margin-top: 4px; }
.model-base { font-size: 12px; color: var(--c-text-3); margin-top: 2px; word-break: break-all; }
.model-actions { display: flex; gap: 2px; flex-shrink: 0; }
.model-actions :deep(.el-button) { padding: 0 8px; }

.form-grid { display: grid; gap: 14px; }
.form-row { display: grid; grid-template-columns: 90px 1fr; align-items: center; gap: 10px; }
.form-row.inline { grid-template-columns: 90px auto 60px auto; }
.form-row label { font-size: 13px; color: var(--c-text-2); }
.form-row input, .form-row select {
  width: 100%; padding: 8px 10px; border: 1px solid var(--c-border);
  border-radius: 8px; font-size: 13px; outline: none; background: #fff; color: var(--c-text);
}
.form-row input:focus, .form-row select:focus { border-color: var(--c-primary); }
</style>
