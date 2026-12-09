/**
 * 认证状态管理（Pinia Store）
 * 功能：维护登录态、token、用户信息，并提供登录/登出动作
 */

import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import { login as loginApi, getProfile } from '@/api/modules/auth';
import type { CurrentUser } from '@/types';

export const useAuthStore = defineStore(
  'auth',
  () => {
    // ========== 状态 ==========
    const token = ref<string>(localStorage.getItem('access_token') || '');
    const user = ref<CurrentUser | null>(
      localStorage.getItem('user') ? JSON.parse(localStorage.getItem('user')!) : null,
    );

    // ========== 计算属性 ==========
    const isLoggedIn = computed(() => !!token.value);
    const nickname = computed(() => user.value?.nickname || user.value?.username || '未登录');

    /**
     * 执行登录
     * @param username - 用户名
     * @param password - 密码
     */
    async function login(username: string, password: string) {
      const res = await loginApi(username, password);
      token.value = res.data.accessToken;
      user.value = res.data.user;
      // 持久化到 localStorage，刷新后保持登录态
      localStorage.setItem('access_token', token.value);
      localStorage.setItem('user', JSON.stringify(user.value));
    }

    /**
     * 初始化用户信息（应用启动时调用）
     */
    async function initUser() {
      if (token.value && !user.value) {
        try {
          const res = await getProfile();
          user.value = res.data;
          localStorage.setItem('user', JSON.stringify(user.value));
        } catch {
          await logout();
        }
      }
    }

    /**
     * 登出：清理状态与本地存储
     */
    async function logout() {
      token.value = '';
      user.value = null;
      localStorage.removeItem('access_token');
      localStorage.removeItem('user');
    }

    return { token, user, isLoggedIn, nickname, login, initUser, logout };
  },
);
