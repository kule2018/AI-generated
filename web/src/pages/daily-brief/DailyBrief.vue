<!-- 每日简报 -->
<!-- 实现思路：左侧日期最近简报列表，右侧选中简报的结构化详情（要闻/研报/动态/数据看板/明日关注）+ 推送渠道 -->
<template>
  <div class="brief fade-up">
    <div class="page-head">
      <div>
        <h1>每日简报</h1>
        <div class="subtitle">AI 自动聚合要闻、研报与行业动态，一键生成情报简报</div>
      </div>
      <div class="head-actions">
        <el-date-picker
          v-model="date"
          type="date"
          placeholder="选择日期"
          value-format="YYYY-MM-DD"
          size="default"
          @change="loadByDate"
          style="width: 160px"
        />
        <button class="btn btn-primary" :disabled="generating" @click="generateBrief">
          <el-icon v-if="generating" class="is-loading"><Loading /></el-icon>
          {{ generating ? '生成中…' : '生成简报' }}
        </button>
      </div>
    </div>

    <section class="layout-2">
      <!-- 简报列表 -->
      <aside class="panel panel-pad brief-list">
        <div class="card-title"><span>近期简报</span></div>
        <div
          v-for="b in briefs"
          :key="b.id"
          class="brief-card"
          :class="{ active: selected?.id === b.id }"
          @click="select(b)"
        >
          <div class="bc-date">{{ fmtDate(b.brief_date) }}</div>
          <div class="bc-title">{{ b.title }}</div>
          <div class="bc-meta">
            <span class="tag" :class="statusClass(b.status)">{{ statusText(b.status) }}</span>
          </div>
        </div>
        <div v-if="!briefs.length" class="empty">暂无简报，点击右上角生成</div>
      </aside>

      <!-- 详情 -->
      <div class="brief-detail" v-if="selected">
        <div class="panel panel-pad detail-head">
          <h2>{{ selected.title }}</h2>
          <p class="muted">生成于 {{ fmt(selected.brief_date) }}</p>
        </div>

        <div class="block-grid">
          <div class="panel panel-pad">
            <div class="block-title"><i class="bt bt-news"></i>今日要闻 TOP 5</div>
            <ol class="rank-list">
              <li v-for="(n, i) in topNews" :key="i">
                <span class="rk">{{ i + 1 }}</span>
                <div>
                  <div class="rl-title">{{ n.title }}</div>
                  <div class="rl-sub muted">{{ n.source }} · 热度 {{ n.heat }}</div>
                </div>
              </li>
              <li v-if="!topNews.length" class="empty">暂无</li>
            </ol>
          </div>

          <div class="panel panel-pad">
            <div class="block-title"><i class="bt bt-report"></i>深度研报</div>
            <ul class="plain-list">
              <li v-for="(r, i) in deepReports" :key="i">
                <div class="pl-title">{{ r.title }}</div>
                <div class="pl-sub muted">{{ r.summary }}</div>
              </li>
              <li v-if="!deepReports.length" class="empty">暂无</li>
            </ul>
          </div>

          <div class="panel panel-pad">
            <div class="block-title"><i class="bt bt-industry"></i>行业动态速览</div>
            <ul class="plain-list">
              <li v-for="(s, i) in industryNews" :key="i">
                <span class="tag tag-purple">{{ s.source }}</span>
                <span class="muted">{{ s.count }} 条 · 情绪 {{ s.avg_sentiment }}</span>
              </li>
              <li v-if="!industryNews.length" class="empty">暂无</li>
            </ul>
          </div>

          <div class="panel panel-pad">
            <div class="block-title"><i class="bt bt-data"></i>数据看板</div>
            <div class="data-row">
              <div class="data-cell">
                <div class="dc-v">{{ (selected.market_sentiment as any)?.score ?? '—' }}</div>
                <div class="dc-l">市场情绪</div>
              </div>
              <div class="data-cell">
                <div class="dc-v">{{ (selected.market_sentiment as any)?.level ?? '—' }}</div>
                <div class="dc-l">情绪等级</div>
              </div>
            </div>
          </div>

          <div class="panel panel-pad span-2">
            <div class="block-title"><i class="bt bt-focus"></i>明日关注</div>
            <div class="focus-list">
              <span v-for="(f, i) in tomorrowFocus" :key="i" class="tag tag-orange">{{ f }}</span>
              <span v-if="!tomorrowFocus.length" class="empty">暂无安排</span>
            </div>
          </div>
        </div>

        <!-- 推送渠道 -->
        <div class="panel panel-pad push-card">
          <div class="card-title"><span>推送渠道</span></div>
          <div class="push-grid">
            <div class="push-item">
              <div class="push-ico" style="background:#e0ecff;color:#1d4ed8"><el-icon><Connection /></el-icon></div>
              <div class="push-info">
                <div class="push-name">REST API</div>
                <div class="push-sub muted">通过 HTTP 接口推送至业务系统</div>
              </div>
              <span class="tag tag-green">已启用</span>
            </div>
            <div class="push-item">
              <div class="push-ico" style="background:#d6f5e8;color:#059669"><el-icon><Download /></el-icon></div>
              <div class="push-info">
                <div class="push-name">文件下载</div>
                <div class="push-sub muted">导出 Markdown / PDF 简报文件</div>
              </div>
              <span class="tag tag-green">已启用</span>
            </div>
          </div>
        </div>
      </div>

      <div class="panel panel-pad empty-detail" v-else>
        <el-empty description="请选择左侧简报查看详情" />
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { Connection, Download, Loading } from '@element-plus/icons-vue'
import { getRecentBriefs, getBriefByDate, generateBrief as genBrief } from '@/api/modules/daily-brief'
import type { DailyBrief } from '@/types'

const briefs = ref<DailyBrief[]>([])
const selected = ref<DailyBrief | null>(null)
const date = ref(new Date().toISOString().slice(0, 10))
const generating = ref(false)

const topNews = ref<any[]>([])
const deepReports = ref<any[]>([])
const industryNews = ref<any[]>([])
const tomorrowFocus = ref<any[]>([])

function parseJson(v: any) {
  if (!v) return null
  if (typeof v === 'string') { try { return JSON.parse(v) } catch { return null } }
  return v
}

function applyDetail(b: DailyBrief) {
  selected.value = b
  topNews.value = parseJson(b.top_news) ?? []
  deepReports.value = parseJson(b.deep_reports) ?? []
  industryNews.value = parseJson(b.industry_news) ?? []
  tomorrowFocus.value = parseJson(b.tomorrow_focus) ?? []
}

function select(b: DailyBrief) {
  applyDetail(b)
}

async function loadRecent() {
  const res = await getRecentBriefs(7)
  briefs.value = (res.data as DailyBrief[]) ?? []
  if (briefs.value.length && !selected.value) applyDetail(briefs.value[0])
}

async function loadByDate() {
  try {
    const res = await getBriefByDate(date.value)
    if (res.data) {
      selected.value = res.data as DailyBrief
      applyDetail(res.data as DailyBrief)
    } else {
      ElMessage.info('该日期暂无简报，可点击生成')
    }
  } catch (e) {
    ElMessage.error((e as Error).message)
  }
}

async function generateBrief() {
  generating.value = true
  try {
    const res = await genBrief(date.value)
    ElMessage.success('简报已生成')
    await loadRecent()
    if (res.data) applyDetail(res.data as DailyBrief)
  } catch (e) {
    ElMessage.error((e as Error).message)
  } finally {
    generating.value = false
  }
}

function fmtDate(s?: string) {
  return s ? new Date(s).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' }) : ''
}
function fmt(s?: string) {
  return s ? new Date(s).toLocaleString('zh-CN') : ''
}
function statusClass(s: string) {
  return s === 'ready' ? 'tag-green' : s === 'failed' ? 'tag-red' : 'tag-gray'
}
function statusText(s: string) {
  return s === 'ready' ? '已就绪' : s === 'generating' ? '生成中' : s === 'failed' ? '失败' : '待生成'
}

onMounted(loadRecent)
</script>

<style scoped>
.layout-2 { display: grid; grid-template-columns: 300px 1fr; gap: 18px; align-items: start; }
.head-actions { display: flex; gap: 10px; align-items: center; }

.brief-list { position: sticky; top: 84px; display: flex; flex-direction: column; gap: 10px; }
.brief-card {
  padding: 12px 14px; border-radius: 12px; cursor: pointer;
  border: 1px solid transparent; transition: all 0.15s ease;
}
.brief-card:hover { background: var(--c-primary-soft); }
.brief-card.active { background: var(--c-primary-soft); border-color: var(--c-primary-light); }
.bc-date { font-size: 12px; color: var(--c-text-3); }
.bc-title { font-size: 14px; font-weight: 500; margin: 4px 0 8px; color: var(--c-text); }
.bc-meta { display: flex; align-items: center; justify-content: space-between; }

.brief-detail { display: flex; flex-direction: column; gap: 18px; }
.detail-head h2 { font-size: 19px; font-weight: 700; }
.detail-head p { font-size: 13px; margin-top: 4px; }

.block-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; }
.span-2 { grid-column: span 2; }
.block-title { display: flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 600; margin-bottom: 14px; }
.bt { width: 18px; height: 18px; border-radius: 5px; display: inline-block; }
.bt-news { background: #e0ecff; }
.bt-report { background: #d6f5e8; }
.bt-industry { background: #ece4ff; }
.bt-data { background: #fdeccb; }
.bt-focus { background: #ffe1e1; }

.rank-list { list-style: none; display: flex; flex-direction: column; gap: 12px; counter-reset: n; }
.rank-list li { display: flex; gap: 10px; }
.rk {
  width: 22px; height: 22px; border-radius: 6px; flex-shrink: 0;
  background: var(--c-primary); color: #fff; font-weight: 700; font-size: 12px;
  display: grid; place-items: center;
}
.rl-title { font-size: 13px; color: var(--c-text); }
.rl-sub { font-size: 12px; margin-top: 2px; }

.plain-list { list-style: none; display: flex; flex-direction: column; gap: 12px; }
.plain-list li { border-bottom: 1px dashed var(--c-border); padding-bottom: 10px; }
.plain-list li:last-child { border-bottom: none; padding-bottom: 0; }
.pl-title { font-size: 13px; font-weight: 500; color: var(--c-text); }
.pl-sub { font-size: 12px; margin-top: 4px; line-height: 1.5; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }

.data-row { display: flex; gap: 16px; }
.data-cell { flex: 1; background: var(--c-bg); border-radius: 10px; padding: 14px; text-align: center; }
.dc-v { font-size: 22px; font-weight: 700; color: var(--c-primary); }
.dc-l { font-size: 12px; color: var(--c-text-2); margin-top: 4px; }

.focus-list { display: flex; flex-wrap: wrap; gap: 10px; }
.empty-detail { display: grid; place-items: center; min-height: 360px; }

.push-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
.push-item {
  display: flex; align-items: center; gap: 12px;
  padding: 14px; border: 1px solid var(--c-border); border-radius: 12px;
}
.push-ico { width: 40px; height: 40px; border-radius: 10px; display: grid; place-items: center; font-size: 18px; flex-shrink: 0; }
.push-info { flex: 1; }
.push-name { font-size: 14px; font-weight: 600; }
.push-sub { font-size: 12px; margin-top: 2px; }

.empty { color: var(--c-text-3); font-size: 13px; padding: 8px 0; text-align: center; }

@media (max-width: 1080px) {
  .layout-2 { grid-template-columns: 1fr; }
  .brief-list { position: static; }
  .block-grid { grid-template-columns: 1fr; }
  .span-2 { grid-column: auto; }
}
</style>
