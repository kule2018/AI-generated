<!-- 通用 ECharts 封装组件 -->
<!-- 实现思路：接收 option 属性，自动初始化/更新/销毁图表实例，并处理窗口缩放 -->
<template>
  <div ref="chartRef" class="echart-container" :style="{ height: height }"></div>
</template>

<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, watch, nextTick } from 'vue';
import * as echarts from 'echarts';

// Props：图表配置项与高度
const props = defineProps<{
  option: echarts.EChartsOption;
  height?: string;
}>();

// 图表 DOM 引用与实例
const chartRef = ref<HTMLDivElement>();
let chartInstance: echarts.ECharts | null = null;

/**
 * 初始化图表实例
 */
function initChart() {
  if (!chartRef.value) return;
  chartInstance = echarts.init(chartRef.value);
  chartInstance.setOption(props.option);
}

/**
 * 监听 option 变化，更新图表
 */
watch(
  () => props.option,
  (newOption) => {
    chartInstance?.setOption(newOption, true);
  },
  { deep: true },
);

/**
 * 窗口缩放时重绘
 */
function handleResize() {
  chartInstance?.resize();
}

onMounted(async () => {
  await nextTick();
  initChart();
  window.addEventListener('resize', handleResize);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize);
  chartInstance?.dispose();
});
</script>

<style scoped>
.echart-container {
  width: 100%;
}
</style>
