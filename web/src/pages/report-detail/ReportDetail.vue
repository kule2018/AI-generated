<!-- 研报详情 -->
<!-- 实现思路：单列居中布局 —— 顶部面包屑、标签元信息、摘要、信息来源列表 -->
<template>
  <div class="detail fade-up" v-loading="loading">
    <button class="btn back" @click="router.back()">
      <el-icon><ArrowLeft /></el-icon> 返回研报中心
    </button>

    <article class="paper" v-if="report">
      <div class="d-tags">
        <span class="tag" :class="report.report_type === 'deep' ? 'tag-blue' : 'tag-orange'">
          {{ report.report_type === 'deep' ? '深度研报' : '快讯' }}
        </span>
        <span class="muted">生成于 {{ fmt(report.created_at) }}</span>
        <span class="muted">引用 {{ report.source_count }} 篇</span>
        <span class="muted">重要性 {{ report.importance }}/5</span>
        <button class="btn btn-primary ai-btn" :disabled="generating" @click="onGenerate">
          <el-icon v-if="generating" class="spin"><Loading /></el-icon>
          <el-icon v-else><MagicStick /></el-icon>
          {{ generating ? '生成中…' : 'AI 生成正文' }}
        </button>
      </div>

      <h1 class="d-title">{{ report.title }}</h1>

      <p class="d-summary" v-if="report.ai_summary">{{ report.ai_summary }}</p>

      <div class="d-content">{{ report.content || '正文内容生成中…' }}</div>

      <div class="src-block">
        <div class="card-title">
          <span>信息来源（共 {{ report.items?.length ?? 0 }} 篇）</span>
        </div>
        <ul class="src-list">
          <li v-for="(it, i) in report.items" :key="i" @click="openSrc(it.document?.source_url)">
            <span class="src-idx">{{ i + 1 }}</span>
            <div class="src-body">
              <div class="src-title">{{ it.document?.title || '未知来源' }}</div>
              <div class="src-sub muted">{{ it.document?.source_name }} · {{ fmt(it.document?.published_at) }}</div>
            </div>
            <span class="src-go">查看原文 →</span>
          </li>
          <li v-if="!report.items?.length" class="empty">暂无来源</li>
        </ul>
      </div>
    </article>

    <div v-else-if="!loading" class="panel panel-pad empty">研报不存在或已删除</div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { ArrowLeft, MagicStick, Loading } from '@element-plus/icons-vue'
import { getReport, generateReport } from '@/api/modules/reports'
import type { ReportItem } from '@/types'

const route = useRoute()
const router = useRouter()
const report = ref<ReportItem | null>(null)
const loading = ref(false)
const generating = ref(false)

function fmt(s?: string) {
  return s ? new Date(s).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''
}
function openSrc(url?: string) {
  if (url) window.open(url, '_blank')
}

/** LLM 生成研报正文(需配置 LLM_API_KEY) */
async function onGenerate() {
  if (!report.value) return
  generating.value = true
  try {
    await generateReport(report.value.id)
    ElMessage.success('研报正文已生成')
    await load()
  } catch (e: any) {
    ElMessage.error(e?.message || '生成失败(请检查 LLM_API_KEY 配置)')
  } finally {
    generating.value = false
  }
}

async function load() {
  loading.value = true
  try {
    const id = route.params.id as string
    const res = await getReport(id)
    report.value = (res.data as ReportItem) ?? null
  } catch (e) {
    ElMessage.error((e as Error).message)
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<style scoped>
.back { margin-bottom: 16px; }
.paper {
  max-width: 860px;
  margin: 0 auto;
  background: #fff;
  border: 1px solid var(--c-border);
  border-radius: 16px;
  padding: 36px 40px;
  box-shadow: var(--shadow);
}
.d-tags { display: flex; align-items: center; gap: 14px; font-size: 13px; flex-wrap: wrap; }
.ai-btn { margin-left: auto; }
.ai-btn:disabled { opacity: .6; cursor: not-allowed; }
.spin { animation: spin 1.2s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.d-title { font-size: 26px; font-weight: 700; line-height: 1.35; margin: 18px 0 16px; color: var(--c-text); }
.d-summary {
  background: var(--c-primary-soft);
  border-left: 3px solid var(--c-primary);
  border-radius: 10px; padding: 16px 18px; margin-bottom: 24px;
  font-size: 15px; line-height: 1.8; color: var(--c-text);
}
.d-content { font-size: 15px; line-height: 1.9; color: var(--c-text); white-space: pre-wrap; margin-bottom: 30px; }

.src-block {
  border-top: 1px solid var(--c-border);
  padding-top: 22px;
}
.card-title { font-size: 16px; font-weight: 600; color: var(--c-text); margin-bottom: 14px; }
.src-list { list-style: none; display: flex; flex-direction: column; }
.src-list li {
  display: flex; align-items: flex-start; gap: 12px;
  padding: 14px 8px; border-bottom: 1px solid var(--c-border);
  cursor: pointer; transition: background 0.15s ease;
}
.src-list li:last-child { border-bottom: none; }
.src-list li:hover { background: var(--c-primary-soft); border-radius: 10px; }
.src-idx {
  width: 24px; height: 24px; border-radius: 7px;
  background: var(--c-primary-soft); color: var(--c-primary);
  font-size: 12px; font-weight: 700; display: grid; place-items: center; flex-shrink: 0; margin-top: 2px;
}
.src-body { flex: 1; min-width: 0; }
.src-title { font-size: 14px; color: var(--c-text); line-height: 1.45; }
.src-sub { font-size: 12px; margin-top: 4px; }
.src-go { color: var(--c-primary); font-size: 13px; font-weight: 500; margin-top: 2px; white-space: nowrap; }

.empty { color: var(--c-text-3); font-size: 13px; padding: 10px 0; text-align: center; }

@media (max-width: 720px) {
  .paper { padding: 24px 18px; }
}
</style>
