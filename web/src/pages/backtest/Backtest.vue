<!--
  策略回测页
  功能:MA 金叉/动量突破策略回测,展示收益/回撤/胜率与净值曲线
  后端:modules/backtest(基于 quote_klines)
-->
<template>
  <div class="backtest-page fade-up">
    <div class="page-head">
      <div>
        <h1>策略回测</h1>
        <p class="subtitle">基于历史日K(quote_klines)验证简单策略 · 数据不足时自动触发采集回填</p>
      </div>
    </div>

    <div class="panel panel-pad form-panel">
      <el-form inline label-width="80px" @submit.prevent>
        <el-form-item label="股票">
          <el-input v-model="form.symbol" placeholder="如 600519 / hk00700 / AAPL" style="width: 160px" />
        </el-form-item>
        <el-form-item label="策略">
          <el-select v-model="form.strategy" style="width: 160px">
            <el-option label="MA 金叉/死叉" value="ma_cross" />
            <el-option label="动量突破" value="momentum" />
          </el-select>
        </el-form-item>
        <template v-if="form.strategy === 'ma_cross'">
          <el-form-item label="短均线">
            <el-input-number v-model="form.shortN" :min="2" :max="60" style="width: 110px" />
          </el-form-item>
          <el-form-item label="长均线">
            <el-input-number v-model="form.longN" :min="5" :max="250" style="width: 110px" />
          </el-form-item>
        </template>
        <template v-else>
          <el-form-item label="观察期">
            <el-input-number v-model="form.lookback" :min="3" :max="60" style="width: 110px" />
          </el-form-item>
          <el-form-item label="触发涨幅%">
            <el-input-number v-model="form.threshold" :min="1" :max="30" :step="1" style="width: 110px" />
          </el-form-item>
          <el-form-item label="持有天数">
            <el-input-number v-model="form.holdDays" :min="1" :max="30" style="width: 110px" />
          </el-form-item>
        </template>
        <el-form-item label="区间">
          <el-select v-model="form.days" style="width: 110px">
            <el-option label="120 日" :value="120" />
            <el-option label="250 日" :value="250" />
            <el-option label="500 日" :value="500" />
          </el-select>
        </el-form-item>
        <el-form-item>
          <el-button type="primary" :loading="running" @click="run">运行回测</el-button>
        </el-form-item>
      </el-form>
    </div>

    <!-- 结果区 -->
    <template v-if="result">
      <div class="stats-grid">
        <div class="stat-card" :class="result.stats.totalReturn >= 0 ? 'up' : 'down'">
          <span class="stat-label">总收益</span>
          <span class="stat-value mono">{{ sign(result.stats.totalReturn) }}{{ result.stats.totalReturn.toFixed(2) }}%</span>
        </div>
        <div class="stat-card" :class="result.stats.annualReturn >= 0 ? 'up' : 'down'">
          <span class="stat-label">年化收益</span>
          <span class="stat-value mono">{{ sign(result.stats.annualReturn) }}{{ result.stats.annualReturn.toFixed(2) }}%</span>
        </div>
        <div class="stat-card">
          <span class="stat-label">最大回撤</span>
          <span class="stat-value mono down">-{{ result.stats.maxDrawdown.toFixed(2) }}%</span>
        </div>
        <div class="stat-card">
          <span class="stat-label">胜率</span>
          <span class="stat-value mono">{{ result.stats.winRate.toFixed(1) }}%</span>
        </div>
        <div class="stat-card">
          <span class="stat-label">交易次数</span>
          <span class="stat-value mono">{{ result.stats.trades }}</span>
        </div>
        <div class="stat-card" :class="result.stats.buyAndHoldReturn >= 0 ? 'up' : 'down'">
          <span class="stat-label">买入持有对照</span>
          <span class="stat-value mono">{{ sign(result.stats.buyAndHoldReturn) }}{{ result.stats.buyAndHoldReturn.toFixed(2) }}%</span>
        </div>
      </div>

      <div class="panel kline-panel">
        <div class="panel-pad kline-head">
          <span class="kline-title">{{ result.symbol }} · {{ result.strategy === 'ma_cross' ? 'MA 金叉/死叉' : '动量突破' }}</span>
          <span class="muted-2">策略净值 vs 买入持有</span>
        </div>
        <div class="kline-body">
          <EChart :option="equityOption" height="320px" />
        </div>
      </div>

      <div v-if="result.trades.length" class="panel trades-panel">
        <div class="panel-pad kline-head">
          <span class="kline-title">交易记录({{ result.trades.length }})</span>
          <el-button size="small" :icon="Download" @click="exportTrades">导出交易记录</el-button>
        </div>
        <el-table :data="result.trades" stripe size="small">
          <el-table-column prop="date" label="日期" width="140" />
          <el-table-column label="方向" width="100">
            <template #default="{ row }">
              <span class="tag" :class="row.side === 'buy' ? 'tag-red' : 'tag-green'">{{ row.side === 'buy' ? '买入' : '卖出' }}</span>
            </template>
          </el-table-column>
          <el-table-column label="价格" width="120" align="right">
            <template #default="{ row }"><span class="mono">{{ row.price.toFixed(2) }}</span></template>
          </el-table-column>
        </el-table>
      </div>
    </template>

    <div v-else class="panel panel-pad empty-hint muted-2">输入股票代码与策略参数,点击「运行回测」查看结果</div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { Download } from '@element-plus/icons-vue';
import EChart from '@/components/EChart.vue';
import { runBacktest, type BacktestResult, type BacktestParams } from '@/api/modules/quotes';
import { exportCsv, stamp } from '@/utils/csv';
import type { EChartsOption } from 'echarts';

const form = reactive<BacktestParams>({
  symbol: 'sh600519',
  strategy: 'ma_cross',
  days: 250,
  shortN: 5,
  longN: 20,
  lookback: 10,
  threshold: 5,
  holdDays: 5,
});

const running = ref(false);
const result = ref<BacktestResult | null>(null);

async function run() {
  if (!form.symbol.trim()) {
    ElMessage.warning('请输入股票代码');
    return;
  }
  running.value = true;
  try {
    const res = await runBacktest({ ...form });
    result.value = res.data ?? null;
    if (!result.value) ElMessage.warning('回测无结果(可能 K 线数据不足)');
  } catch (e: any) {
    ElMessage.error(e?.message || '回测失败');
  } finally {
    running.value = false;
  }
}

const sign = (v: number) => (v > 0 ? '+' : '');

function exportTrades() {
  if (!result.value?.trades.length) return;
  exportCsv(
    `回测交易_${result.value.symbol}_${stamp()}`,
    ['日期', '方向', '价格'],
    result.value.trades.map((t) => [t.date, t.side === 'buy' ? '买入' : '卖出', t.price]),
  );
  ElMessage.success('交易记录已导出');
}

const equityOption = computed<EChartsOption>(() => {
  const r = result.value;
  const dates = r?.equity?.map((_, i) => `T${i}`) ?? [];
  return {
    backgroundColor: 'transparent',
    animation: false,
    tooltip: { trigger: 'axis' },
    legend: { data: ['策略净值', '买入持有'], top: 4, left: 8, itemWidth: 14, itemHeight: 8 },
    grid: { left: 60, right: 24, top: 40, bottom: 30 },
    xAxis: { type: 'category', data: dates, axisLine: { lineStyle: { color: '#cbd5e1' } } },
    yAxis: { type: 'value', scale: true, splitLine: { lineStyle: { color: '#eef1f5' } } },
    series: [
      {
        name: '策略净值',
        type: 'line',
        data: r?.equity ?? [],
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 2, color: '#1d4ed8' },
        areaStyle: { opacity: 0.08, color: '#1d4ed8' },
      },
      {
        name: '买入持有',
        type: 'line',
        data: r?.benchmark ?? [],
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 1, color: '#94a3b8', type: 'dashed' },
      },
    ],
  };
});
</script>

<style scoped>
.form-panel {
  margin-bottom: 18px;
}
.stats-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 12px;
  margin-bottom: 18px;
}
.stat-card {
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  box-shadow: var(--shadow);
}
.stat-card.up .stat-value { color: var(--up, #dc2626); }
.stat-card.down .stat-value { color: #059669; }
.stat-label {
  font-size: 12px;
  color: var(--text-2);
}
.stat-value {
  font-size: 20px;
  font-weight: 700;
}
.kline-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid var(--border);
}
.kline-title {
  font-size: 15px;
  font-weight: 700;
}
.kline-body {
  padding: 12px 16px;
}
.trades-panel {
  margin-top: 18px;
}
.trades-panel .panel-pad {
  border-bottom: 1px solid var(--border);
}
.empty-hint {
  text-align: center;
  padding: 48px 0;
}
.up { color: #dc2626; }
.down { color: #059669; }
</style>
