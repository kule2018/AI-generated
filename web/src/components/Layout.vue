<!-- 顶部导航栏布局 -->
<template>
  <div class="layout">
    <header class="topbar">
      <div class="brand">
        <div class="logo">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none">
            <rect x="3" y="5" width="18" height="14" rx="3" stroke="#fff" stroke-width="1.8"/>
            <path d="M7 10h10M7 14h6" stroke="#fff" stroke-width="1.5" stroke-linecap="round"/>
          </svg>
        </div>
        <div class="brand-text">
          <span class="brand-name">智览</span>
          <span class="brand-ai">AI</span>
        </div>
      </div>

      <nav class="nav">
        <!-- 主菜单(过滤掉"设置"三个模块,统一放到末尾的下拉) -->
        <RouterLink
          v-for="item in mainMenus"
          :key="item.path"
          :to="item.path"
          class="nav-item"
          active-class="active"
        >
          <component :is="item.icon" class="nav-ico" />
          <span>{{ item.label }}</span>
        </RouterLink>
        <!-- "设置"下拉:聚合 Agent 编排 / 模型配置 / 配置 -->
        <el-dropdown trigger="click" @command="onNavCmd" class="nav-settings">
          <div class="nav-item nav-dropdown-trigger" :class="{ active: settingsActive }">
            <el-icon class="nav-ico"><Setting /></el-icon>
            <span>设置</span>
            <el-icon class="caret-sm"><ArrowDown /></el-icon>
          </div>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item command="agents">
                <el-icon><Cpu /></el-icon> Agent 编排
              </el-dropdown-item>
              <el-dropdown-item command="model-config">
                <el-icon><Connection /></el-icon> 模型配置
              </el-dropdown-item>
              <el-dropdown-item command="settings">
                <el-icon><Setting /></el-icon> 系统配置
              </el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </nav>

      <div class="topbar-right">
        <span class="sys-status" :class="statusClass">
          <i class="dot" :class="dotClass"></i> {{ statusText }}
        </span>
        <el-dropdown trigger="click" @command="onCommand">
          <div class="user-chip">
            <div class="avatar">{{ userInitial }}</div>
            <div class="user-meta">
              <span class="user-name">{{ userName }}</span>
              <span class="user-role">{{ userRole }}</span>
            </div>
            <el-icon class="caret"><ArrowDown /></el-icon>
          </div>
          <template #dropdown>
            <el-dropdown-menu class="user-menu">
              <!-- 头部:用户信息 -->
              <div class="user-menu-head">
                <div class="avatar lg">{{ userInitial }}</div>
                <div class="umh-meta">
                  <div class="umh-name">{{ userName }}</div>
                  <div class="umh-role">{{ userRole }}</div>
                </div>
              </div>
              <el-divider class="um-divider" />
              <!-- 通知设置(快捷入口,避开 nav 设置下拉的重复) -->
              <el-dropdown-item command="notify">
                <el-icon><Bell /></el-icon> 通知设置
              </el-dropdown-item>
              <!-- 帮助文档 -->
              <el-dropdown-item command="docs">
                <el-icon><Document /></el-icon> 帮助文档
              </el-dropdown-item>
              <el-divider class="um-divider" />
              <!-- 退出登录 -->
              <el-dropdown-item command="logout" divided>
                <el-icon><SwitchButton /></el-icon> 退出登录
              </el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </div>
    </header>

    <main class="content">
      <router-view v-slot="{ Component }">
        <transition name="page" mode="out-in">
          <component :is="Component" />
        </transition>
      </router-view>
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRouter, RouterLink, RouteRecordRaw } from 'vue-router'
import { ElMessage, ElNotification } from 'element-plus'
import { useAuthStore } from '../stores/auth'
import { getHealth } from '../api/modules/settings'
import { wsClient } from '../utils/ws'
import { bus } from '../utils/event-bus'
import type { SystemHealth } from '../types'
import {
  Odometer, Calendar, Document, DataAnalysis, Monitor, Setting, Cpu, Connection,
  TrendCharts, Bell, DataLine, ArrowDown, SwitchButton, User,
} from '@element-plus/icons-vue'

const router = useRouter()
const auth = useAuthStore()

// 从路由 meta 自动生成菜单，避免菜单与路由不同步（如旧代码 /reports 指向不存在路由）
const iconMap: Record<string, any> = {
  Odometer, Calendar, Document, DataAnalysis, Monitor, Setting, Cpu, Connection, TrendCharts, Bell, DataLine,
}
const menus = (router.options.routes || [])
  .find((r) => r.path === '/')
  ?.children?.filter((c: RouteRecordRaw) => !c.meta?.hidden)
  .map((c: RouteRecordRaw) => ({
    path: '/' + c.path,
    label: (c.meta?.menuTitle ?? c.meta?.title) as string,
    icon: iconMap[c.meta?.icon as string] ?? Document,
  })) ?? []

const userName = computed(() => auth.user?.username ?? '未登录')
const userRole = computed(() => auth.user?.roles?.[0] ?? 'guest')
const userInitial = computed(() => (auth.user?.username ?? 'U').charAt(0).toUpperCase())

// 顶栏系统状态：轮询真实健康接口
const health = ref<SystemHealth | null>(null)
const healthLoading = ref(false)
let timer: any = null

const statusText = computed(() => {
  if (healthLoading.value && !health.value) return '连接中…'
  if (!health.value) return '状态未知'
  return health.value.healthy ? '系统运行中' : '运行异常'
})
const statusClass = computed(() => (health.value?.healthy === false ? 'abnormal' : 'normal'))
const dotClass = computed(() => {
  if (healthLoading.value && !health.value) return 'dot-pending'
  return health.value?.healthy ? 'dot-ok' : 'dot-bad'
})

async function loadHealth() {
  healthLoading.value = true
  try {
    const res = await getHealth()
    health.value = res.data
    // 后端从不可达 → 健康,且 WebSocket 未连,尝试连接
    if (res.data?.healthy && !wsClient.isConnected()) wsClient.connect()
  } catch {
    health.value = null
  } finally {
    healthLoading.value = false
  }
}

function onCommand(cmd: string) {
  if (cmd === 'logout') {
    auth.logout()
    ElMessage.success('已退出登录')
    router.push('/login')
  } else if (cmd === 'notify') {
    // 跳转到告警页并触发通知设置弹窗(由 Alerts.vue 监听 'open:notify-config' 事件)
    router.push('/alerts')
    setTimeout(() => bus.emit('open:notify-config'), 150)
  } else if (cmd === 'docs') {
    window.open('http://docs.local/zh-docs', '_blank')
  }
}

/** 顶栏"设置"下拉命令:跳转对应模块 */
function onNavCmd(cmd: string) {
  if (cmd === 'agents') router.push('/agents')
  else if (cmd === 'model-config') router.push('/model-config')
  else if (cmd === 'settings') router.push('/settings')
}

/** 这些模块已并入 nav 末尾的"设置"下拉,从主菜单过滤掉(避免重复显示) */
const HIDDEN_FROM_NAV = ['/agents', '/model-config', '/settings']
interface NavItem { path: string; label: string; icon: any }
const mainMenus = computed(() =>
  (menus as NavItem[]).filter((m) => !HIDDEN_FROM_NAV.includes(m.path))
)

/** "设置"下拉是否处于激活态(用于触发器高亮) */
const settingsActive = computed(() => {
  const p = router.currentRoute.value.path
  return ['/agents', '/model-config', '/settings'].some((x) => p.startsWith(x))
})

onMounted(async () => {
  // 先注册 handlers,后端健康时才创建连接(避免 socket.io 自动重连刷屏)
  wsClient.register({
    onAlert: (data) => {
      ElNotification({
        title: '行情告警触发',
        message: data.message || `${data.name}(${data.symbol}) 触发告警`,
        type: 'warning',
        duration: 6000,
      })
    },
    onAnomalies: (list) => {
      if (list?.length) {
        ElNotification({
          title: `异动提醒:${list.length} 个标的`,
          message: list
            .slice(0, 3)
            .map((a) => `${a.name}(${a.symbol}) ${a.signals?.join('/') ?? ''}`)
            .join(' · '),
          type: 'info',
          duration: 6000,
        })
      }
    },
    onCollect: (r) => {
      ElNotification({
        title: '行情采集完成',
        message: `快照 ${r.snapshots} 条,日K ${r.klines} 条(${r.elapsedMs}ms)`,
        type: 'success',
        duration: 4000,
      })
    },
  })

  // 首次健康检查:成功才创建 WS;失败则在 3s 后重试,仍失败则跳过(loadHealth 后续会恢复时自动连)
  let backendUp = false;
  try {
    const res = await getHealth();
    if (res?.data) {
      health.value = res.data;
      backendUp = !!res.data.healthy;
    }
  } catch { /* 后端不可达 */ }
  timer = setInterval(loadHealth, 15000);

  if (backendUp) {
    wsClient.connect();
  } else {
    setTimeout(async () => {
      try {
        const res = await getHealth();
        if (res?.data?.healthy) {
          health.value = res.data;
          wsClient.connect();
        }
      } catch { /* 仍不可达,等下次 loadHealth 恢复后再连 */ }
    }, 3000);
  }
})
onUnmounted(() => { if (timer) clearInterval(timer) })
</script>

<style scoped>
.layout {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.topbar {
  position: sticky;
  top: 0;
  height: var(--topbar-h);
  display: flex;
  align-items: center;
  gap: 32px;
  padding: 0 28px;
  background: #fff;
  color: var(--c-text);
  border-bottom: 1px solid var(--c-border);
  box-shadow: 0 1px 4px rgba(15, 23, 42, 0.04);
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}
.logo {
  width: 34px; height: 34px;
  display: grid; place-items: center;
  border-radius: 9px;
  background: linear-gradient(135deg, var(--c-primary), var(--c-primary-light));
  box-shadow: 0 2px 6px rgba(29, 78, 216, 0.22);
}
.brand-text {
  display: flex;
  align-items: center;
  gap: 6px;
}
.brand-name {
  font-size: 18px;
  font-weight: 700;
  color: var(--c-text);
  letter-spacing: 0.5px;
}
.brand-ai {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 18px;
  padding: 0 6px;
  border-radius: 5px;
  font-size: 11px;
  font-weight: 700;
  color: #fff;
  background: var(--c-primary);
}

.nav {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: 1;
}
.nav-item {
  display: inline-flex;
  flex-direction: row;
  flex-wrap: nowrap;
  align-items: center;
  gap: 4px;
  height: var(--topbar-h);
  padding: 0 12px;
  font-size: 14px;
  font-weight: 500;
  color: var(--c-text-2);
  border-bottom: 2px solid transparent;
  transition: all 0.18s ease;
}
.nav-item span { white-space: nowrap; }
.nav-item:hover {
  color: var(--c-primary);
  background: rgba(29, 78, 216, 0.04);
}
.nav-item.active {
  color: var(--c-primary);
  border-bottom-color: var(--c-primary);
  font-weight: 600;
}
.nav-ico {
  display: inline-block;
  width: 1em;
  height: 1em;
  font-size: 14px;
  line-height: 1;
  vertical-align: middle;
  flex-shrink: 0;
}
.nav-ico svg {
  display: block;
  width: 100%;
  height: 100%;
}

.topbar-right { display: flex; align-items: center; gap: 18px; }
.sys-status {
  display: inline-flex; align-items: center; gap: 6px;
  font-size: 12px; padding: 4px 10px; border-radius: 999px;
  transition: all 0.2s ease;
}
.sys-status.normal { color: #059669; background: #e6f9f0; }
.sys-status.abnormal { color: #fff; background: rgba(239, 68, 68, 0.92); animation: pulse 1.4s ease-in-out infinite; }
.dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }
.dot-ok { background: #34d399; box-shadow: 0 0 0 3px rgba(52, 211, 153, 0.25); }
.dot-bad { background: #fecaca; box-shadow: 0 0 0 3px rgba(254, 202, 202, 0.4); }
.dot-pending { background: #fbbf24; box-shadow: 0 0 0 3px rgba(251, 191, 36, 0.3); }

.user-chip {
  display: flex; align-items: center; gap: 9px;
  padding: 5px 10px 5px 6px;
  border-radius: 999px;
  background: #f1f5f9;
  cursor: pointer;
  transition: background 0.18s ease;
}
.user-chip:hover { background: #e2e8f0; }
.avatar {
  width: 30px; height: 30px; border-radius: 50%;
  display: grid; place-items: center;
  background: var(--c-primary); color: #fff;
  font-weight: 700; font-size: 14px;
}
.user-meta { display: flex; flex-direction: column; line-height: 1.2; }
.user-name { font-size: 13px; font-weight: 600; color: var(--c-text); }
.user-role { font-size: 11px; color: var(--c-text-2); }
.caret { color: var(--c-text-2); font-size: 13px; }

/* 用户下拉菜单 */
.user-menu { min-width: 220px; padding: 4px 0; }
.user-menu-head {
  display: flex; align-items: center; gap: 12px;
  padding: 10px 14px 6px;
}
.user-menu-head .avatar.lg {
  width: 42px; height: 42px; font-size: 16px;
}
.umh-meta { display: flex; flex-direction: column; gap: 2px; }
.umh-name { font-size: 14px; font-weight: 700; color: var(--c-text); }
.umh-role { font-size: 11px; color: var(--c-text-2); text-transform: uppercase; letter-spacing: 0.5px; }
.um-divider { margin: 4px 0 !important; }
.user-menu .el-dropdown-item { display: flex; align-items: center; gap: 8px; padding: 8px 14px; }
.user-menu .el-dropdown-item .el-icon { font-size: 14px; color: var(--c-text-2); }
.user-menu .el-dropdown-item:hover .el-icon { color: var(--c-primary); }

/* nav 中的"设置"下拉触发器 */
.nav-settings { display: inline-block; }
.nav-settings > .nav-dropdown-trigger {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 8px 14px;
  border-radius: 8px;
  color: var(--c-text-2);
  cursor: pointer;
  font-size: 13.5px;
  transition: all .15s;
}
.nav-settings > .nav-dropdown-trigger:hover { background: #f1f5f9; color: var(--c-primary); }
.nav-settings > .nav-dropdown-trigger.active { background: var(--c-primary-soft); color: var(--c-primary); font-weight: 600; }
.caret-sm { font-size: 11px; opacity: 0.7; }

.content {
  flex: 1;
  padding: 24px 28px 36px;
  max-width: 1480px;
  width: 100%;
  margin: 0 auto;
}

.page-enter-active, .page-leave-active { transition: opacity 0.22s ease, transform 0.22s ease; }
.page-enter-from { opacity: 0; transform: translateY(6px); }
.page-leave-to { opacity: 0; transform: translateY(-6px); }

@keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.7; } }
</style>
