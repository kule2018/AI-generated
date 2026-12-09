/**
 * Vue 单文件组件类型声明
 * 让 TypeScript 识别 .vue 文件导入
 */

declare module '*.vue' {
  import type { DefineComponent } from 'vue';
  const component: DefineComponent<{}, {}, any>;
  export default component;
}
