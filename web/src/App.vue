<!-- 应用根组件 -->
<template>
  <router-view />
</template>

<script setup lang="ts">
// 根组件仅承载路由视图，无需额外逻辑
</script>

<style>
/* 全局基础样式 */
* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

html,
body,
#app {
  height: 100%;
  font-family: 'Helvetica Neue', Helvetica, 'PingFang SC', 'Microsoft YaHei', Arial, sans-serif;
  background-color: #f5f7fa;
  color: #303133;
}

a {
  text-decoration: none;
  color: inherit;
}
</style>
