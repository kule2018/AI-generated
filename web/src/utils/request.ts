/**
 * Axios 请求封装
 * 功能：
 * 1. 统一注入 BaseURL 与 Bearer Token
 * 2. 统一处理响应（解包 data、错误提示）
 * 3. 401 未授权时跳转登录
 */

import axios, { AxiosInstance, AxiosResponse } from 'axios';
import type { ApiResponse } from '@/types';

// 创建 Axios 实例
const instance: AxiosInstance = axios.create({
  // 开发环境使用 Vite 代理转发 /api
  baseURL: import.meta.env.VITE_API_BASE_URL ?? '/api/v1',
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// 请求拦截器：注入 Token
instance.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('access_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error),
);

// 响应拦截器：解包并统一错误处理
instance.interceptors.response.use(
  (response: AxiosResponse<ApiResponse>): any => {
    const res = response.data;
    // 业务状态码非 0 视为错误
    if (res.code !== 0) {
      return Promise.reject(new Error(res.message || '请求失败'));
    }
    return res;
  },
  (error) => {
    // HTTP 层错误
    if (error.response?.status === 401) {
      localStorage.removeItem('access_token');
      localStorage.removeItem('user');
      window.location.href = '/login';
    }
    const msg = error.response?.data?.message || error.message || '网络错误';
    return Promise.reject(new Error(msg));
  },
);

/**
 * 通用 GET 请求
 * @param url - 接口路径
 * @param params - 查询参数
 * @returns Promise<ApiResponse>
 */
export function get<T = unknown>(url: string, params?: Record<string, unknown>): Promise<any> {
  return instance.get<ApiResponse<T>>(url, { params });
}

/**
 * 通用 POST 请求
 * @param url - 接口路径
 * @param data - 请求体
 * @returns Promise<ApiResponse>
 */
export function post<T = unknown>(url: string, data?: Record<string, unknown>): Promise<any> {
  return instance.post<ApiResponse<T>>(url, data);
}

/**
 * 通用 PUT 请求
 * @param url - 接口路径
 * @param data - 请求体
 * @returns Promise<ApiResponse>
 */
export function put<T = unknown>(url: string, data?: Record<string, unknown>): Promise<any> {
  return instance.put<ApiResponse<T>>(url, data);
}

/**
 * 通用 PATCH 请求
 * @param url - 接口路径
 * @param data - 请求体
 * @returns Promise<ApiResponse>
 */
export function patch<T = unknown>(url: string, data?: Record<string, unknown>): Promise<any> {
  return instance.patch<ApiResponse<T>>(url, data);
}

/**
 * 通用 DELETE 请求
 * @param url - 接口路径
 * @returns Promise<ApiResponse>
 */
export function del<T = unknown>(url: string): Promise<any> {
  return instance.delete<ApiResponse<T>>(url);
}

export default instance;
