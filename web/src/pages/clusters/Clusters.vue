<!-- 聚类分析 -->
<!-- 实现思路：左侧 SVG 力导向关系图（节点=主题簇，连线=相关性），右侧主题簇卡片列表 -->
<template>
  <div class="clusters fade-up">
    <div class="page-head">
      <div>
        <h1>聚类分析</h1>
        <div class="subtitle">基于语义向量的新闻聚类，自动发现热点主题簇与相关关系</div>
      </div>
      <div class="head-actions">
        <button class="btn btn-primary" :disabled="running" @click="runClusterNow">
          <el-icon v-if="running" class="is-loading"><Loading /></el-icon>
          {{ running ? '分析中…' : '执行聚类' }}
        </button>
      </div>
    </div>

    <section class="layout-2">
      <!-- 关系图 -->
      <div class="panel graph-card">
        <div class="card-title pad">
          <span>主题关系图</span>
          <span class="muted">节点大小 = 热度，连线 = 相关度</span>
        </div>
        <div class="graph-wrap">
          <svg ref="svgRef" :viewBox="`0 0 ${W} ${H}`" class="graph" v-if="pos.length">
            <line
              v-for="(e, i) in edges"
              :key="'e' + i"
              :x1="pos[e.s].x" :y1="pos[e.s].y"
              :x2="pos[e.t].x" :y2="pos[e.t].y"
              class="edge"
            />
            <g
              v-for="(n, i) in nodes"
              :key="'n' + i"
              :transform="`translate(${pos[i].x},${pos[i].y})`"
              class="node"
              :class="{ sel: selected?.id === n.id }"
              @click="select(n)"
            >
              <circle :r="nodeR(n)" :fill="n.color" />
              <circle :r="nodeR(n)" fill="none" stroke="#fff" stroke-width="2" />
              <text class="node-label">{{ n.short }}</text>
            </g>
          </svg>
        </div>
      </div>

      <!-- 主题列表 -->
      <div class="panel panel-pad side">
        <div class="card-title">
          <span>主题簇列表（共 {{ clusters.length }} 簇）</span>
          <select v-model="sortBy" class="mini-select">
            <option value="importance">按重要性</option>
            <option value="newest">最新</option>
            <option value="size">按规模</option>
          </select>
        </div>
        <div class="cluster-list">
          <div
            v-for="c in sortedClusters"
            :key="c.id"
            class="cluster-card"
            :class="{ active: selected?.id === c.id }"
            @click="select(c)"
          >
            <div class="cc-head">
              <el-icon class="cc-bolt"><Lightning /></el-icon>
              <span class="cc-name">{{ c.name }}</span>
              <span class="cc-stars">★★★★★<span class="cc-stars-off" :style="{ width: starOff(c) }">★★★★★</span></span>
            </div>
            <p class="cc-summary">{{ c.summary || '暂无摘要' }}</p>
            <div class="cc-tags">
              <span v-for="(k, i) in c.keywords.slice(0, 4)" :key="i" class="tag tag-blue">{{ k }}</span>
            </div>
            <div class="cc-foot">
              <span class="muted">{{ c._count?.items ?? 0 }} 篇文档</span>
              <span class="cc-more">查看详情 →</span>
            </div>
          </div>
          <div v-if="!clusters.length" class="empty">暂无聚类主题</div>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, computed } from 'vue'
import { ElMessage } from 'element-plus'
import { Loading, Lightning } from '@element-plus/icons-vue'
import { getClusters, runCluster } from '@/api/modules/clusters'
import type { ClusterTopic } from '@/types'

const W = 520, H = 460
const clusters = ref<ClusterTopic[]>([])
const selected = ref<ClusterTopic | null>(null)
const running = ref(false)
const sortBy = ref<'importance' | 'newest' | 'size'>('importance')

const sortedClusters = computed(() => {
  const arr = [...clusters.value]
  if (sortBy.value === 'importance') arr.sort((a, b) => (b.importance ?? 0) - (a.importance ?? 0))
  else if (sortBy.value === 'size') arr.sort((a, b) => (b._count?.items ?? 0) - (a._count?.items ?? 0))
  return arr
})

function starOff(c: ClusterTopic) {
  const v = c.importance ?? 0
  return `${100 - (v / 5) * 100}%`
}

const palette = ['#1d4ed8', '#0ea5e9', '#6d28d9', '#059669', '#f59e0b', '#ef4444', '#0891b2', '#db2777']
function colorOf(c: ClusterTopic) {
  const i = clusters.value.findIndex((x) => x.id === c.id)
  return palette[i % palette.length]
}

const nodes = computed(() => clusters.value.map((c, i) => ({
  id: c.id,
  short: c.name.slice(0, 2),
  color: palette[i % palette.length],
  heat: c.heat_score ?? 0,
})) as { id: string; short: string; color: string; heat: number }[])

const edges = ref<{ s: number; t: number }[]>([])
const pos = ref<{ x: number; y: number }[]>([])

function nodeR(n: any) {
  return 16 + Math.min(20, (n.heat || 0) / 6)
}

// 简单力导向布局（确定性，避免随机抖动）
function layout() {
  const n = nodes.value.length
  const arr: { x: number; y: number }[] = []
  for (let i = 0; i < n; i++) {
    const ang = (i / Math.max(1, n)) * Math.PI * 2
    const r = n > 1 ? 150 : 0
    arr.push({ x: W / 2 + Math.cos(ang) * r, y: H / 2 + Math.sin(ang) * r })
  }
  // 松弛迭代
  for (let iter = 0; iter < 60; iter++) {
    const disp = arr.map(() => ({ x: 0, y: 0 }))
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let dx = arr[i].x - arr[j].x
        let dy = arr[i].y - arr[j].y
        let d = Math.hypot(dx, dy) || 1
        const f = 1200 / (d * d)
        dx /= d; dy /= d
        disp[i].x += dx * f; disp[i].y += dy * f
        disp[j].x -= dx * f; disp[j].y -= dy * f
      }
      // 向中心吸引
      disp[i].x += (W / 2 - arr[i].x) * 0.02
      disp[i].y += (H / 2 - arr[i].y) * 0.02
    }
    for (let i = 0; i < n; i++) {
      arr[i].x += Math.max(-12, Math.min(12, disp[i].x))
      arr[i].y += Math.max(-12, Math.min(12, disp[i].y))
      arr[i].x = Math.max(30, Math.min(W - 30, arr[i].x))
      arr[i].y = Math.max(30, Math.min(H - 30, arr[i].y))
    }
  }
  pos.value = arr
}

function buildEdges() {
  const n = nodes.value.length
  const e: { s: number; t: number }[] = []
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      // 基于热度差构造确定性相关关系
      const related = Math.abs((nodes.value[i].heat ?? 0) - (nodes.value[j].heat ?? 0)) < 30
      if (related) e.push({ s: i, t: j })
    }
  }
  edges.value = e
}

function select(node: { id: string }) {
  const c = clusters.value.find((x) => x.id === node.id)
  if (c) selected.value = c
}

async function load() {
  const res = await getClusters()
  clusters.value = (res.data as ClusterTopic[]) ?? []
  buildEdges()
  layout()
  if (clusters.value.length && !selected.value) selected.value = clusters.value[0]
}

async function runClusterNow() {
  running.value = true
  try {
    await runCluster({ algorithm: 'kmeans' })
    ElMessage.success('聚类分析已触发')
    await load()
  } catch (e) {
    ElMessage.error((e as Error).message)
  } finally {
    running.value = false
  }
}

onMounted(load)
</script>

<style scoped>
.layout-2 { display: grid; grid-template-columns: 1.2fr 1fr; gap: 18px; align-items: start; }
.head-actions { display: flex; gap: 10px; }
.graph-card { display: flex; flex-direction: column; }
.card-title.pad { padding: 18px 22px 0; }
.graph-wrap { padding: 10px 14px 18px; }
.graph { width: 100%; height: 460px; display: block; }
.edge { stroke: #cdd6e4; stroke-width: 1.4; }
.node { cursor: pointer; transition: opacity 0.15s ease; }
.node:hover circle:first-child { filter: brightness(1.1); }
.node.sel circle:first-child { stroke: var(--c-primary); stroke-width: 3; }
.node-label { fill: #fff; font-size: 12px; font-weight: 700; text-anchor: middle; dominant-baseline: central; pointer-events: none; }

.side { position: sticky; top: 84px; }
.cluster-list { display: flex; flex-direction: column; gap: 12px; max-height: 560px; overflow-y: auto; }
.cluster-card { padding: 14px 16px; border: 1px solid var(--c-border); border-radius: 12px; cursor: pointer; transition: all 0.15s ease; }
.cluster-card:hover { border-color: var(--c-primary-light); background: var(--c-primary-soft); }
.cluster-card.active { border-color: var(--c-primary); background: var(--c-primary-soft); }
.cc-head { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
.cc-bolt { color: #f59e0b; font-size: 15px; }
.cc-name { font-size: 14px; font-weight: 600; flex: 1; }
.cc-stars { position: relative; color: #f5b301; font-size: 12px; letter-spacing: 1px; white-space: nowrap; }
.cc-stars-off { position: absolute; left: 0; top: 0; overflow: hidden; color: #dbe2ec; }
.cc-summary { font-size: 12px; color: var(--c-text-2); line-height: 1.6; margin-bottom: 10px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.cc-tags { display: flex; flex-wrap: wrap; gap: 6px; }
.cc-foot { display: flex; align-items: center; justify-content: space-between; margin-top: 10px; font-size: 12px; }
.cc-more { color: var(--c-primary); font-weight: 500; }
.mini-select { height: 32px; border: 1px solid var(--c-border); border-radius: 8px; padding: 0 8px; font-size: 12px; background: #fff; color: var(--c-text); outline: none; }
.empty { color: var(--c-text-3); font-size: 13px; padding: 20px; text-align: center; }

@media (max-width: 1080px) {
  .layout-2 { grid-template-columns: 1fr; }
  .side { position: static; }
}
</style>
