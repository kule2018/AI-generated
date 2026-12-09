<!-- 研报中心 -->
<!-- 实现思路：顶部筛选栏（搜索 + 类型 + 时间排序），卡片网格展示研报，点击进入详情 -->
<template>
  <div class="research fade-up">
    <div class="page-head">
      <div>
        <h1>研报中心</h1>
        <div class="subtitle">AI 自动生成的深度研报与快讯，覆盖多领域情报</div>
      </div>
    </div>

    <!-- 筛选栏 -->
    <div class="toolbar panel panel-pad">
      <div class="search-box">
        <el-icon class="search-ico"><Search /></el-icon>
        <input v-model="filters.keyword" placeholder="搜索研报标题、摘要…" @keyup.enter="load" />
      </div>
      <div class="filters">
        <button
          v-for="t in typeTabs"
          :key="t.value"
          class="chip"
          :class="{ on: filters.reportType === t.value }"
          @click="setType(t.value)"
        >
          {{ t.label }}
        </button>
      </div>
      <div class="sort">
        <span class="muted">排序</span>
        <select v-model="filters.sort" @change="load">
          <option value="newest">最新发布</option>
          <option value="hot">热度优先</option>
          <option value="importance">重要度</option>
        </select>
      </div>
    </div>

    <!-- 卡片网格 -->
    <section class="grid" v-loading="loading">
      <article
        v-for="r in reports"
        :key="r.id"
        class="r-card panel"
        @click="goDetail(r.id)"
      >
        <div class="r-head">
          <span class="r-time">{{ fmt(r.created_at) }}</span>
          <span class="star" @click.stop="toggleStar(r)">
            <el-icon><StarFilled v-if="r.fav" /><Star v-else /></el-icon>
          </span>
        </div>
        <h3 class="r-title">{{ r.title }}</h3>
        <p class="r-summary">{{ r.ai_summary || r.subtitle || '暂无摘要' }}</p>
        <div class="r-tags">
          <span class="tag tag-blue">{{ r.report_type === 'deep' ? '深度研报' : '快讯' }}</span>
          <span v-if="r.category" class="tag tag-purple">{{ r.category }}</span>
          <span v-if="r.importance >= 4" class="tag tag-red">重点</span>
        </div>
        <div class="r-foot">
          <span class="r-stat"><el-icon><Connection /></el-icon> {{ r.source_count }} 引用</span>
          <span class="r-stat"><el-icon><View /></el-icon> {{ r.view_count }}</span>
        </div>
      </article>
      <div v-if="!loading && !reports.length" class="empty panel panel-pad">暂无研报数据</div>
    </section>

    <div class="pager">
      <button class="btn" :disabled="page <= 1" @click="page--; load()">上一页</button>
      <span class="muted">第 {{ page }} 页 / 共 {{ Math.max(1, Math.ceil(total / limit)) }} 页</span>
      <button class="btn" :disabled="page >= Math.ceil(total / limit)" @click="page++; load()">下一页</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Search, View, Connection, Star, StarFilled } from '@element-plus/icons-vue'
import { getReports } from '@/api/modules/reports'
import type { ReportItem } from '@/types'

const router = useRouter()
const reports = ref<ReportItem[]>([])
const loading = ref(false)
const total = ref(0)
const page = ref(1)
const limit = ref(12)

const typeTabs = [
  { label: '全部', value: '' },
  { label: '深度研报', value: 'deep' },
  { label: '快讯', value: 'flash' },
]

const filters = reactive({
  keyword: '',
  reportType: '',
  sort: 'newest',
})

function setType(v: string) {
  filters.reportType = v
  page.value = 1
  load()
}

function fmt(s: string) {
  return new Date(s).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })
}

async function load() {
  loading.value = true
  try {
    const res = await getReports({
      page: page.value,
      limit: limit.value,
      keyword: filters.keyword || undefined,
      reportType: filters.reportType || undefined,
      sort: filters.sort,
    })
    reports.value = res.data ?? []
    total.value = res.total ?? 0
  } catch (e) {
    ElMessage.error((e as Error).message)
  } finally {
    loading.value = false
  }
}

function goDetail(id: string) {
  router.push('/research/' + id)
}
function toggleStar(r: ReportItem) {
  r.fav = !r.fav
}

onMounted(load)
</script>

<style scoped>
.toolbar { display: flex; align-items: center; gap: 16px; margin-bottom: 18px; flex-wrap: wrap; }
.search-box {
  position: relative; flex: 1; min-width: 240px;
}
.search-box input {
  width: 100%; height: 40px;
  padding: 0 14px 0 38px;
  border: 1px solid var(--c-border); border-radius: 10px;
  font-size: 14px; outline: none; transition: border-color 0.15s ease;
  background: #fff;
}
.search-box input:focus { border-color: var(--c-primary); }
.search-ico { position: absolute; left: 12px; top: 50%; transform: translateY(-50%); color: var(--c-text-3); }

.filters { display: flex; gap: 8px; }
.chip {
  height: 36px; padding: 0 16px; border-radius: 9px;
  border: 1px solid var(--c-border); background: #fff; color: var(--c-text-2);
  font-size: 13px; cursor: pointer; transition: all 0.15s ease;
}
.chip:hover { color: var(--c-primary); border-color: var(--c-primary-light); }
.chip.on { background: var(--c-primary); border-color: var(--c-primary); color: #fff; }

.sort { display: flex; align-items: center; gap: 8px; }
.sort select {
  height: 36px; border: 1px solid var(--c-border); border-radius: 9px;
  padding: 0 10px; outline: none; background: #fff; color: var(--c-text); font-size: 13px;
}

.grid {
  display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 18px; min-height: 200px;
}
.r-card { padding: 18px 20px; cursor: pointer; transition: transform 0.18s ease, box-shadow 0.18s ease; }
.r-card:hover { transform: translateY(-4px); box-shadow: var(--shadow-hover); }
.r-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
.r-time { font-size: 12px; color: var(--c-text-3); }
.star { color: #f5b301; cursor: pointer; font-size: 16px; transition: transform 0.15s ease; }
.star:hover { transform: scale(1.15); }
.r-title {
  font-size: 16px; font-weight: 600; color: var(--c-text); line-height: 1.4;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
  min-height: 44px;
}
.r-summary {
  font-size: 13px; color: var(--c-text-2); line-height: 1.6; margin: 10px 0 14px;
  display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden;
  min-height: 60px;
}
.r-tags { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; }
.r-foot { display: flex; align-items: center; gap: 16px; font-size: 12px; color: var(--c-text-3); }
.r-stat { display: inline-flex; align-items: center; gap: 4px; }

.pager { display: flex; align-items: center; justify-content: center; gap: 16px; margin-top: 24px; }
.empty { grid-column: 1 / -1; text-align: center; color: var(--c-text-3); padding: 40px; }
</style>
