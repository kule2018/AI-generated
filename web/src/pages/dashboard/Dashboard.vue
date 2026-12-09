<!-- 工作台 -->
<!-- 布局：顶部 4 张统计卡 → 一行两列（今日要闻 TOP5 + 采集与产出趋势） → 最新研报整行 -->
<template>
  <div class="dashboard fade-up">
    <div class="page-head">
      <div>
        <h1>工作台</h1>
        <div class="subtitle">欢迎回来，今日数据总览 · 智能情报采集、分析与推送的统一运营视图</div>
      </div>
      <div class="head-actions">
        <span class="tag tag-blue">{{ today }}</span>
        <button class="btn" @click="refresh"><el-icon><Refresh /></el-icon> 刷新数据</button>
      </div>
    </div>

    <!-- 统计卡 -->
    <section class="stat-grid">
      <div v-for="s in stats" :key="s.key" class="stat-card panel" :style="{ '--accent': s.color }">
        <div class="stat-ico"><component :is="s.icon" /></div>
        <div class="stat-body">
          <div class="stat-value">{{ s.value }}</div>
          <div class="stat-label">{{ s.label }}</div>
        </div>
        <div class="stat-foot">{{ s.hint }}</div>
      </div>
    </section>

    <!-- 主体区：要闻 TOP5 + 趋势图 并排 -->
    <section class="grid-2">
      <div class="panel panel-pad">
        <div class="card-title"><span>今日要闻 TOP 5</span></div>
        <ul class="news-list">
          <li v-for="(n, i) in topNews" :key="i">
            <span class="rank">{{ i + 1 }}</span>
            <span class="news-title">{{ n.title }}</span>
            <span class="tag tag-blue">{{ (n.tags && n.tags[0]) || '要闻' }}</span>
          </li>
          <li v-if="!topNews.length" class="empty">暂无要闻数据</li>
        </ul>
      </div>

      <div class="panel panel-pad chart-card">
        <div class="card-title">
          <span>采集与产出趋势（近 7 日）</span>
          <div class="legend">
            <span><i class="lg lg-collected"></i>采集</span>
            <span><i class="lg lg-report"></i>研报</span>
          </div>
        </div>
        <div class="bars">
          <div v-for="(d, i) in trend" :key="i" class="bar-col">
            <div class="bar-wrap">
              <div class="bar bar-collected" :style="{ height: barH(d.collected) }"></div>
              <div class="bar bar-report" :style="{ height: barH(d.report) }"></div>
            </div>
            <div class="bar-label">{{ monthDay(d.date) }}</div>
          </div>
        </div>
      </div>
    </section>

    <!-- 最新研报：整行 -->
    <section class="panel panel-pad report-section">
      <div class="card-title">
        <span>最新研报</span>
        <RouterLink to="/reports" class="more">全部 →</RouterLink>
      </div>
      <ul class="report-list">
        <li v-for="r in reports" :key="r.id" class="report-item" @click="goReport(r.id)">
          <div class="report-thumb">{{ (r.title || '').slice(0, 1) }}</div>
          <div class="report-info">
            <div class="report-name">{{ r.title }}</div>
            <div class="report-sub">
              <span class="muted">{{ r.category || '情报研报' }}</span>
              <span class="dot-sep">·</span>
              <span class="muted">{{ fmt(r.created_at) }}</span>
            </div>
          </div>
          <span class="star"><el-icon><StarFilled v-if="false" /><Star v-else /></el-icon></span>
          <span class="tag tag-green report-status">已发布</span>
          <el-icon class="chev"><ArrowRight /></el-icon>
        </li>
        <li v-if="!reports.length" class="empty">暂无研报</li>
      </ul>
    </section>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, computed } from 'vue'
import { useRouter, RouterLink } from 'vue-router'
import { ArrowRight, Refresh, Star, StarFilled } from '@element-plus/icons-vue'
import { Document, CopyDocument, Connection, Files } from '@element-plus/icons-vue'
import { getTodayStats, getStatsTrend } from '@/api/modules/settings'
import { getReports } from '@/api/modules/reports'
import { getDocuments } from '@/api/modules/documents'
import type { TodayStats, TrendPoint, ReportItem, DocumentItem } from '@/types'

const router = useRouter()

const today = new Date().toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' })
const trend = ref<TrendPoint[]>([])
const topNews = ref<DocumentItem[]>([])
const reports = ref<ReportItem[]>([])

const statData = ref<TodayStats>({ todayCollected: 0, todayDedup: 0, todayCluster: 0, todayReport: 0 })

const stats = computed(() => [
  { key: 'collected', label: '今日采集', value: statData.value.todayCollected, hint: '较昨日 +12%', color: '#1d4ed8', icon: Document },
  { key: 'dedup', label: '今日去重', value: statData.value.todayDedup, hint: `去重率 ${dedupRate.value}%`, color: '#0ea5e9', icon: CopyDocument },
  { key: 'cluster', label: '今日聚类', value: statData.value.todayCluster, hint: '主题簇生成', color: '#6d28d9', icon: Connection },
  { key: 'report', label: '今日研报', value: statData.value.todayReport, hint: '已发布', color: '#059669', icon: Files },
])

const dedupRate = computed(() => {
  const c = statData.value.todayCollected
  const d = statData.value.todayDedup
  if (!c) return 0
  return ((d / c) * 100).toFixed(1)
})

const maxVal = computed(() => {
  const all = trend.value.flatMap((t) => [t.collected, t.report])
  return Math.max(1, ...all)
})
function barH(v: number) {
  return Math.round((v / maxVal.value) * 100) + '%'
}
function monthDay(d: string) {
  const p = d.split('-')
  return `${p[1]}/${p[2]}`
}
function fmt(s: string) {
  return new Date(s).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}
function goReport(id: string) {
  router.push(`/research/${id}`)
}

async function load() {
  const [s, t, docs, rs] = await Promise.all([
    getTodayStats(),
    getStatsTrend(7),
    getDocuments({ page: 1, limit: 5 }),
    getReports({ page: 1, limit: 5 }),
  ])
  statData.value = (s.data as TodayStats) ?? statData.value
  trend.value = (t.data as TrendPoint[]) ?? []
  topNews.value = ((docs.data as any).data ?? []) as DocumentItem[]
  reports.value = ((rs.data as any).data ?? []) as ReportItem[]
}
function refresh() {
  load()
}

onMounted(load)
</script>

<style scoped>
.stat-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 18px;
  margin-bottom: 18px;
}
.stat-card {
  position: relative;
  padding: 20px 22px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  overflow: hidden;
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}
.stat-card:hover { transform: translateY(-3px); box-shadow: var(--shadow-hover); }
.stat-card::after {
  content: '';
  position: absolute;
  right: -20px; top: -20px;
  width: 90px; height: 90px;
  border-radius: 50%;
  background: var(--accent);
  opacity: 0.08;
}
.stat-ico {
  width: 40px; height: 40px;
  border-radius: 11px;
  display: grid; place-items: center;
  background: var(--accent);
  color: #fff;
  font-size: 20px;
  margin-bottom: 6px;
}
.stat-value { font-size: 30px; font-weight: 700; color: var(--c-text); line-height: 1; }
.stat-label { font-size: 13px; color: var(--c-text-2); }
.stat-foot { font-size: 12px; color: var(--c-text-3); margin-top: 2px; }

.grid-2 {
  display: grid;
  grid-template-columns: 1fr 1.4fr;
  gap: 18px;
  margin-bottom: 18px;
}
.card-title {
  display: flex; align-items: center; justify-content: space-between;
  font-size: 15px; font-weight: 600; color: var(--c-text);
  margin-bottom: 16px;
}
.more { font-size: 13px; color: var(--c-primary); font-weight: 500; }

.legend { display: flex; gap: 14px; font-size: 12px; color: var(--c-text-2); }
.legend .lg { display: inline-block; width: 9px; height: 9px; border-radius: 2px; margin-right: 5px; }
.lg-collected { background: var(--c-primary); }
.lg-report { background: #10b981; }

.bars {
  display: flex; align-items: flex-end; gap: 18px;
  height: 160px; padding: 10px 4px 0;
  border-bottom: 1px solid var(--c-border);
}
.bar-col { flex: 1; height: 100%; display: flex; flex-direction: column; align-items: center; }
.bar-wrap { flex: 1; width: 100%; display: flex; align-items: flex-end; justify-content: center; gap: 6px; }
.bar {
  width: 16px; border-radius: 5px 5px 0 0;
  transition: height 0.5s ease;
  min-height: 2px;
}
.bar-collected { background: linear-gradient(180deg, var(--c-primary-light), var(--c-primary)); }
.bar-report { background: linear-gradient(180deg, #34d399, #10b981); }
.bar-label { font-size: 11px; color: var(--c-text-3); margin-top: 8px; }

.news-list { list-style: none; display: flex; flex-direction: column; gap: 12px; }
.news-list li { display: flex; align-items: center; gap: 10px; font-size: 13px; }
.rank {
  width: 20px; height: 20px; border-radius: 6px;
  background: var(--c-primary-soft); color: var(--c-primary);
  font-weight: 700; font-size: 12px;
  display: grid; place-items: center; flex-shrink: 0;
}
.news-title { flex: 1; color: var(--c-text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.report-list { list-style: none; display: flex; flex-direction: column; }
.report-item {
  display: flex; align-items: center; gap: 12px;
  padding: 12px 6px;
  border-bottom: 1px solid var(--c-border);
  cursor: pointer; transition: background 0.15s ease;
}
.report-item:last-child { border-bottom: none; }
.report-item:hover { background: var(--c-primary-soft); border-radius: 10px; }
.report-thumb {
  width: 38px; height: 38px; border-radius: 10px;
  background: linear-gradient(135deg, var(--c-primary), var(--c-primary-light));
  color: #fff; font-weight: 700; font-size: 18px;
  display: grid; place-items: center; flex-shrink: 0;
}
.report-info { flex: 1; min-width: 0; }
.report-name { font-size: 14px; font-weight: 500; color: var(--c-text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.report-sub { font-size: 12px; margin-top: 3px; display: flex; gap: 6px; }
.dot-sep { color: var(--c-text-3); }
.star { color: #f5b301; font-size: 16px; }
.report-status { flex-shrink: 0; }
.chev { color: var(--c-text-3); }
.empty { color: var(--c-text-3); font-size: 13px; padding: 12px 0; text-align: center; }

@media (max-width: 1080px) {
  .stat-grid { grid-template-columns: repeat(2, 1fr); }
  .grid-2 { grid-template-columns: 1fr; }
}
</style>
