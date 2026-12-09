/**
 * 前端路由配置
 * 功能：定义页面路由、登录守卫、菜单映射
 */

import { createRouter, createWebHistory, RouteRecordRaw } from 'vue-router';
import { useAuthStore } from '@/stores/auth';

// 路由表：路径 -> 组件映射
const routes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'Login',
    component: () => import('@/pages/login/Login.vue'),
    meta: { title: '登录', public: true },
  },
  {
    path: '/',
    component: () => import('@/components/Layout.vue'),
    redirect: '/dashboard',
    children: [
      {
        path: 'dashboard',
        name: 'Dashboard',
        component: () => import('@/pages/dashboard/Dashboard.vue'),
        meta: { title: '工作台', icon: 'Odometer' },
      },
      {
        path: 'quotes',
        name: 'Quotes',
        component: () => import('@/pages/quotes/Quotes.vue'),
        meta: { title: '实时行情', icon: 'TrendCharts' },
      },
      {
        path: 'alerts',
        name: 'Alerts',
        component: () => import('@/pages/alerts/Alerts.vue'),
        meta: { title: '价格告警', icon: 'Bell' },
      },
      {
        path: 'backtest',
        name: 'Backtest',
        component: () => import('@/pages/backtest/Backtest.vue'),
        meta: { title: '策略回测', icon: 'DataLine' },
      },
      {
        path: 'daily-brief',
        name: 'DailyBrief',
        component: () => import('@/pages/daily-brief/DailyBrief.vue'),
        meta: { title: '每日简报', icon: 'Calendar' },
      },
      {
        path: 'research',
        name: 'Research',
        component: () => import('@/pages/research/Research.vue'),
        meta: { title: '研报中心', icon: 'Document' },
      },
      {
        path: 'research/:id',
        name: 'ReportDetail',
        component: () => import('@/pages/report-detail/ReportDetail.vue'),
        meta: { title: '研报详情', hidden: true },
      },
      {
        path: 'clusters',
        name: 'Clusters',
        component: () => import('@/pages/clusters/Clusters.vue'),
        meta: { title: '聚类分析', icon: 'DataAnalysis' },
      },
      {
        path: 'monitor',
        name: 'Monitor',
        component: () => import('@/pages/monitor/Monitor.vue'),
        meta: { title: '实时监控', icon: 'Monitor' },
      },
      {
        path: 'agents',
        name: 'Agents',
        component: () => import('@/pages/agents/Agents.vue'),
        meta: { title: 'Agent 编排', icon: 'Cpu' },
      },
      {
        path: 'model-config',
        name: 'ModelConfig',
        component: () => import('@/pages/model-config/ModelConfig.vue'),
        meta: { title: '模型配置管理', menuTitle: '模型配置', icon: 'Connection' },
      },
      {
        path: 'settings',
        name: 'Settings',
        component: () => import('@/pages/settings/Settings.vue'),
        meta: { title: '系统配置', menuTitle: '配置', icon: 'Setting' },
      },
    ],
  },
  // 未匹配路由重定向到工作台
  { path: '/:pathMatch(.*)*', redirect: '/dashboard' },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
});

// 全局前置守卫：未登录跳转登录页
router.beforeEach((to, _from, next) => {
  const auth = useAuthStore();
  if (to.meta.public) {
    next();
    return;
  }
  if (!auth.isLoggedIn) {
    next('/login');
    return;
  }
  next();
});

export default router;
