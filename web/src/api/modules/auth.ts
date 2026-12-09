/**
 * 认证相关 API 封装
 */

import { post, get } from '@/utils/request';
import type { CurrentUser } from '@/types';

export interface LoginResult {
  accessToken: string;
  user: CurrentUser;
}

/**
 * 用户登录
 * @param username - 用户名
 * @param password - 密码
 * @returns 登录结果（token + 用户信息）
 */
export function login(username: string, password: string) {
  return post<LoginResult>('/auth/login', { username, password });
}

/**
 * 获取当前用户信息
 * @returns 用户信息
 */
export function getProfile() {
  return get<CurrentUser>('/auth/profile');
}
