/**
 * Vite 配置文件
 * 功能：配置开发服务器、代理（解决跨域）、路径别名
 */

import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  // 插件：Vue SFC 解析
  plugins: [vue()],

  // 路径别名：@ -> src 目录
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },

  server: {
    // 开发服务器端口
    port: 3000,
    // 自动打开浏览器
    open: true,
    // 代理：将 /api 请求转发到后端，避免跨域
    proxy: {
      '/api': {
        target: process.env.VITE_API_BASE_URL ?? 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },

  build: {
    // 生产构建输出目录
    outDir: 'dist',
    chunkSizeWarningLimit: 1500,
    emptyOutDir: false,
  },
});
