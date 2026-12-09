<!-- 系统配置 -->
<template>
  <div class="settings fade-up">
    <div class="page-head">
      <div>
        <h1>系统配置</h1>
        <div class="subtitle">管理监控主题、爬虫站点配置、采集频率、推送渠道</div>
      </div>
      <button class="btn btn-primary" @click="saveAll">
        <el-icon><Check /></el-icon> 保存配置
      </button>
    </div>

    <div class="settings-grid">
      <!-- 左侧：监控主题管理 -->
      <section class="panel panel-pad">
        <div class="card-title"><span>监控主题管理</span></div>
        <div class="topic-list">
          <div v-for="t in topics" :key="t.id" class="topic-row">
            <div class="topic-main">
              <div class="topic-name">{{ t.name }}</div>
              <div class="topic-key">关键词: {{ (t.keywords ? t.keywords.split(/[、,，\s]+/) : []).join('、') || '—' }}</div>
            </div>
            <div class="topic-actions">
              <span class="status-dot" :class="t.is_enabled ? 'on' : 'off'"></span>
              <span class="status-text">{{ t.is_enabled ? '启用' : '停用' }}</span>
              <el-switch v-model="t.is_enabled" @change="() => toggleTopic(t)" />
              <el-button text type="danger" size="small" @click="removeTopic(t)">
                <el-icon><Close /></el-icon>
              </el-button>
            </div>
          </div>
          <div v-if="!topics.length" class="empty">暂无监控主题</div>
        </div>

        <div class="topic-form">
          <input v-model="topicForm.name" placeholder="输入新主题名称..." />
          <input v-model="topicForm.keywords" placeholder="关键词 (英文逗号分隔，如: AI,芯片,监管)" />
          <button class="btn btn-primary btn-block" @click="addTopic">添加主题</button>
        </div>
      </section>

      <!-- 右侧：爬虫站点配置 -->
      <section class="panel panel-pad">
        <div class="card-title">
          <span>爬虫站点配置</span>
          <button class="btn btn-primary btn-sm" @click="showSiteForm = !showSiteForm">
            <el-icon><Plus /></el-icon> {{ showSiteForm ? '取消' : '新增' }}
          </button>
        </div>

        <div v-if="showSiteForm" class="site-form">
          <div class="form-row">
            <label>站点名称</label>
            <input v-model="siteForm.name" placeholder="如：新浪财经" />
          </div>
          <div class="form-row">
            <label>分类标签</label>
            <select v-model="siteForm.category">
              <option value="综合">综合</option>
              <option value="财经">财经</option>
              <option value="科技">科技</option>
              <option value="金融">金融</option>
              <option value="AI">AI</option>
            </select>
          </div>
          <div class="form-row">
            <label>站点 URL</label>
            <input v-model="siteForm.url" placeholder="https://example.com/news" />
          </div>
          <div class="form-row">
            <label>CSS 选择器</label>
            <input v-model="siteForm.selector" placeholder=".news-list a, .headline h2 a" />
          </div>
          <div class="form-row">
            <label>链接属性</label>
            <input v-model="siteForm.linkAttr" placeholder="href" />
          </div>
          <button class="btn btn-primary btn-block" @click="addSite">确认添加</button>
        </div>

        <div class="site-list">
          <div v-for="s in sites" :key="s.id" class="site-row">
            <div class="site-main">
              <div class="site-name">{{ s.name }} <span class="site-tag">{{ s.category || '综合' }}</span></div>
              <div class="site-url">{{ s.url }}</div>
            </div>
            <el-switch v-model="s.is_enabled" @change="() => toggleSite(s)" />
          </div>
          <div v-if="!sites.length" class="empty">暂无爬虫站点</div>
        </div>

        <!-- 采集与调度（紧凑卡片） -->
        <div class="sched-card">
          <div class="card-title"><span>采集与调度</span></div>
          <div class="cfg-row">
            <label>采集频率（Cron）</label>
            <input v-model="config.collect_cron" placeholder="*/30 * * * *" />
          </div>
          <div class="cfg-row">
            <label>日报生成时间</label>
            <input v-model="config.brief_time" placeholder="08:00" />
          </div>
          <div class="cfg-row">
            <label>推送渠道</label>
            <div class="cfg-checks">
              <label class="ck"><input type="checkbox" v-model="config.push_api_enabled" /> REST API</label>
              <label class="ck"><input type="checkbox" v-model="config.push_file_enabled" /> 文件下载</label>
            </div>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import { Check, Plus, Close } from '@element-plus/icons-vue'
import {
  getMonitorTopics, createMonitorTopic, updateMonitorTopic, deleteMonitorTopic,
} from '@/api/modules/monitor'
import {
  getCrawlerSites, createCrawlerSite, updateCrawlerSite, deleteCrawlerSite, getSystemConfig, updateSystemConfig,
} from '@/api/modules/settings'
import type { MonitorTopic, CrawlerSite, SystemConfig } from '@/types'

const topics = ref<MonitorTopic[]>([])
const sites = ref<CrawlerSite[]>([])
const config = ref<SystemConfig>({
  id: '', collect_cron: '', brief_time: '', push_api_enabled: false, push_file_enabled: false,
})

const showSiteForm = ref(false)
const topicForm = ref({ name: '', keywords: '' })
const siteForm = ref({ name: '', category: '综合', url: '', selector: '', linkAttr: 'href' })

async function loadTopics() {
  const res = await getMonitorTopics()
  topics.value = (res.data as MonitorTopic[]) ?? []
}
async function loadSites() {
  const res = await getCrawlerSites()
  sites.value = (res.data as CrawlerSite[]) ?? []
}
async function loadConfig() {
  const res = await getSystemConfig()
  config.value = (res.data as SystemConfig) ?? config.value
}

function addTopic() {
  const { name, keywords } = topicForm.value
  if (!name) { ElMessage.warning('请输入主题名称'); return }
  createMonitorTopic({ name, keywords, isEnabled: true }).then(() => {
    ElMessage.success('已添加')
    topicForm.value = { name: '', keywords: '' }
    loadTopics()
  })
}
function toggleTopic(t: MonitorTopic) {
  updateMonitorTopic(t.id, { isEnabled: t.is_enabled }).catch(() => loadTopics())
}
function removeTopic(t: MonitorTopic) {
  deleteMonitorTopic(t.id).then(() => { ElMessage.success('已删除'); loadTopics() })
}

function addSite() {
  const f = siteForm.value
  if (!f.name || !f.url) { ElMessage.warning('请填写站点名称与 URL'); return }
  createCrawlerSite({ ...f }).then(() => {
    ElMessage.success('已添加站点')
    showSiteForm.value = false
    siteForm.value = { name: '', category: '综合', url: '', selector: '', linkAttr: 'href' }
    loadSites()
  })
}
function toggleSite(s: CrawlerSite) {
  updateCrawlerSite(s.id, { isEnabled: s.is_enabled }).catch(() => loadSites())
}
function removeSite(s: CrawlerSite) {
  deleteCrawlerSite(s.id).then(() => { ElMessage.success('已删除'); loadSites() })
}

function saveAll() {
  updateSystemConfig({
    collect_cron: config.value.collect_cron,
    brief_time: config.value.brief_time,
    push_api_enabled: config.value.push_api_enabled,
    push_file_enabled: config.value.push_file_enabled,
  }).then(() => ElMessage.success('配置已保存'))
}

onMounted(() => { loadTopics(); loadSites(); loadConfig() })
</script>

<style scoped>
.settings-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; align-items: start; }

.card-title { display: flex; align-items: center; justify-content: space-between; font-size: 15px; font-weight: 600; color: var(--c-text); margin-bottom: 16px; }

.topic-list { display: flex; flex-direction: column; gap: 10px; margin-bottom: 16px; }
.topic-row {
  display: flex; align-items: center; gap: 12px;
  padding: 12px 14px; border: 1px solid var(--c-border); border-radius: 10px;
}
.topic-main { flex: 1; min-width: 0; }
.topic-name { font-size: 14px; font-weight: 600; color: var(--c-text); }
.topic-key { font-size: 12px; color: var(--c-text-3); margin-top: 3px; }
.topic-actions { display: flex; align-items: center; gap: 8px; }
.status-dot { width: 7px; height: 7px; border-radius: 50%; background: #cbd5e1; }
.status-dot.on { background: #10b981; }
.status-dot.off { background: #94a3b8; }
.status-text { font-size: 12px; color: var(--c-text-2); }

.topic-form { display: flex; flex-direction: column; gap: 10px; }
.topic-form input {
  height: 40px; padding: 0 12px; border: 1px solid var(--c-border); border-radius: 8px;
  outline: none; font-size: 13px;
}
.topic-form input:focus { border-color: var(--c-primary); }

.site-form { background: var(--c-bg); border-radius: 12px; padding: 16px; margin-bottom: 16px; }
.form-row { display: grid; grid-template-columns: 80px 1fr; align-items: center; gap: 10px; margin-bottom: 12px; }
.form-row label { font-size: 13px; color: var(--c-text-2); }
.form-row input, .form-row select {
  height: 38px; padding: 0 12px; border: 1px solid var(--c-border); border-radius: 8px;
  outline: none; font-size: 13px; background: #fff;
}
.form-row input:focus, .form-row select:focus { border-color: var(--c-primary); }

.site-list { display: flex; flex-direction: column; gap: 12px; }
.site-row {
  display: flex; align-items: center; gap: 12px;
  padding: 12px 14px; border: 1px solid var(--c-border); border-radius: 10px;
}
.site-main { flex: 1; min-width: 0; }
.site-name { font-size: 14px; font-weight: 600; color: var(--c-text); }
.site-tag { font-size: 11px; padding: 1px 6px; border-radius: 4px; background: #dbeafe; color: #1d4ed8; margin-left: 6px; }
.site-url { font-size: 12px; color: var(--c-text-3); margin-top: 3px; }

.sched-card { margin-top: 18px; padding-top: 18px; border-top: 1px solid var(--c-border); }
.cfg-row { display: grid; grid-template-columns: 110px 1fr; align-items: center; gap: 10px; padding: 10px 0; border-bottom: 1px solid var(--c-border); }
.cfg-row:last-child { border-bottom: none; }
.cfg-row > label { font-size: 13px; color: var(--c-text-2); }
.cfg-row input { height: 36px; padding: 0 12px; border: 1px solid var(--c-border); border-radius: 8px; outline: none; font-size: 13px; }
.cfg-row input:focus { border-color: var(--c-primary); }
.cfg-checks { display: flex; gap: 20px; }
.ck { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--c-text-2); cursor: pointer; }

.btn-sm { padding: 6px 12px; font-size: 12px; }
.btn-block { width: 100%; justify-content: center; }

.empty { color: var(--c-text-3); font-size: 13px; padding: 16px 4px; text-align: center; }

@media (max-width: 1080px) {
  .settings-grid { grid-template-columns: 1fr; }
}
</style>
