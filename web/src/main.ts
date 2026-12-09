/**
 * 应用入口
 * 功能：创建 Vue 应用，挂载 Pinia、Router、Element Plus，并初始化登录态
 */

import { createApp } from 'vue';
import { createPinia } from 'pinia';
import ElementPlus from 'element-plus';
import 'element-plus/dist/index.css';
import './style.css';
import * as ElementPlusIconsVue from '@element-plus/icons-vue';

import App from './App.vue';
import router from './router';
import { useAuthStore } from './stores/auth';

// 创建应用实例
const app = createApp(App);

// 注册 Pinia（状态管理）
app.use(createPinia());

// 注册路由
app.use(router);

// 注册 Element Plus 组件库
app.use(ElementPlus);

// 全局注册 Element Plus 图标组件
for (const [key, component] of Object.entries(ElementPlusIconsVue)) {
  app.component(key, component);
}

// 初始化用户登录态（若存在 token 则拉取用户信息）
const authStore = useAuthStore();
authStore.initUser().finally(() => {
  app.mount('#app');
});
