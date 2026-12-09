<!--
  实时行情看板(前端直连免费数据源)
  功能:自选股管理 / 实时刷新 / 数据源切换(腾讯·东方财富·Tushare预留) / 日K线
  数据服务:src/utils/quotes.ts(统一封装腾讯/东财双数据源)
  涨跌颜色:红涨绿跌(中国市场惯例)
-->
<template>
  <div class="quotes-page">
    <!-- ── 页头 ── -->
    <div class="page-head">
      <div>
        <h1>实时行情</h1>
        <p class="subtitle">
          前端直连免费行情源 · 腾讯(主) / 东方财富(备) · A股 / 港股 / 美股
          <span v-if="lastUpdate" class="update-time">上次更新 {{ lastUpdate }}</span>
        </p>
      </div>
      <div class="toolbar panel-pad">
        <el-radio-group v-model="source" size="default" @change="onSourceChange">
          <el-radio-button value="tencent">腾讯直连</el-radio-button>
          <el-radio-button value="eastmoney">东财直连</el-radio-button>
          <el-tooltip content="使用当前登录态(admin 已授权),行情经后端转发 · 需后端服务在线" placement="top">
            <el-radio-button value="api">后端API</el-radio-button>
          </el-tooltip>
          <el-radio-button value="tushare">Tushare Pro</el-radio-button>
        </el-radio-group>

        <el-button
          v-if="needsBackend"
          text
          size="small"
          :icon="Setting"
          @click="openTushareConfig"
        >Tushare 设置</el-button>

        <span class="backend-status" :class="backendOnline ? 'ok' : 'down'">
          <i class="status-dot"></i>
          {{ backendOnline ? '后端在线' : '后端离线' }}
          <el-button
            v-if="!backendOnline"
            link
            type="primary"
            size="small"
            :loading="backendChecking"
            @click="checkBackend"
          >重试</el-button>
        </span>

        <div class="toolbar-divider" />

        <span class="muted">自动刷新</span>
        <el-switch v-model="autoRefresh" @change="restartTimer" />
        <el-select v-model="refreshMs" :disabled="!autoRefresh" size="default" style="width: 96px" @change="restartTimer">
          <el-option label="3 秒" :value="3000" />
          <el-option label="5 秒" :value="5000" />
          <el-option label="10 秒" :value="10000" />
          <el-option label="30 秒" :value="30000" />
        </el-select>

        <el-button :icon="Refresh" :loading="loading" @click="fetchAll">刷新</el-button>
        <el-button :icon="Download" @click="exportTable">导出行情</el-button>
      </div>
    </div>

    <!-- ── 后端离线提示(后端API / Tushare 模式) ── -->
    <el-alert
      v-if="needsBackend && !backendOnline"
      class="backend-alert"
      type="warning"
      :closable="false"
      show-icon
      :title="source === 'tushare' ? 'Tushare 需后端代理:后端 API 当前离线' : '后端 API 当前离线'"
      description="请先启动 NestJS 后端服务(cd apps/api && pnpm dev,需 MySQL 运行)。离线时该数据源不可用,可临时切换到「腾讯直连 / 东财直连」。"
    />

    <!-- ── 行情表格 ── -->
    <div class="panel">
      <div class="panel-pad table-head">
        <div class="search-area">
          <el-autocomplete
            v-model="keyword"
            class="stock-search"
            :fetch-suggestions="querySearch"
            placeholder="输入代码或名称搜索,如 600519 / 茅台 / AAPL"
            clearable
            @select="onSelectSearch"
            @keyup.enter="handleAdd"
          >
            <template #prefix>
              <el-icon class="search-ico"><Search /></el-icon>
            </template>
          </el-autocomplete>
          <el-button type="primary" @click="handleAdd">添加自选</el-button>
          <el-tooltip content="搜索建议来自腾讯 smartbox,支持名称拼音/中文/代码;美股请输入代码" placement="top">
            <span class="muted-2 tip">提示:可直接输入 600519、sh600519、hk00700、AAPL、茅台</span>
          </el-tooltip>
        </div>
        <div class="count-info">
          <span class="tag tag-blue">自选 {{ rows.length }} 只</span>
          <span v-if="errorText" class="tag tag-red err-tag">{{ errorText }}</span>
        </div>
      </div>

      <el-table
        v-loading="loading && rows.length === 0"
        :data="rows"
        stripe
        highlight-current-row
        style="width: 100%"
        @row-click="onRowClick"
      >
        <el-table-column label="股票" min-width="190" fixed>
          <template #default="{ row }">
            <div class="stock-cell">
              <div class="stock-name">{{ row.name }}</div>
              <div class="stock-code">
                <span class="mkt-tag" :class="mktClass(row.market)">{{ marketLabel(row.market) }}</span>
                <span class="mono muted-2">{{ row.symbol }}</span>
              </div>
            </div>
          </template>
        </el-table-column>

        <el-table-column label="最新价" width="110" align="right">
          <template #default="{ row }">
            <span class="price mono" :class="trendClass(row)">{{ row.price.toFixed(2) }}</span>
          </template>
        </el-table-column>

        <el-table-column label="涨跌幅" width="140" align="right">
          <template #default="{ row }">
            <div class="pct-cell" :class="trendClass(row)">
              <div class="pct-bar" :class="trendClass(row)" :style="{ width: pctBarWidth(row.changePct) }"></div>
              <span class="pct-text mono">{{ sign(row.changePct) }}{{ row.changePct.toFixed(2) }}%</span>
            </div>
          </template>
        </el-table-column>

        <el-table-column label="涨跌额" width="100" align="right">
          <template #default="{ row }">
            <span class="mono" :class="trendClass(row)">{{ sign(row.change) }}{{ row.change.toFixed(2) }}</span>
          </template>
        </el-table-column>

        <el-table-column label="今开" width="96" align="right">
          <template #default="{ row }"><span class="mono muted">{{ row.open.toFixed(2) }}</span></template>
        </el-table-column>

        <el-table-column label="最高" width="96" align="right">
          <template #default="{ row }"><span class="mono muted">{{ row.high.toFixed(2) }}</span></template>
        </el-table-column>

        <el-table-column label="最低" width="96" align="right">
          <template #default="{ row }"><span class="mono muted">{{ row.low.toFixed(2) }}</span></template>
        </el-table-column>

        <el-table-column label="成交量" width="110" align="right">
          <template #default="{ row }"><span class="mono muted">{{ fmtVolume(row.volume, row.market) }}</span></template>
        </el-table-column>

        <el-table-column label="成交额" width="110" align="right">
          <template #default="{ row }"><span class="mono muted">{{ fmtAmount(row.amount, row.market) }}</span></template>
        </el-table-column>

        <el-table-column label="换手率" width="90" align="right">
          <template #default="{ row }"><span class="mono muted">{{ fmtNum(row.turnoverRate) }}%</span></template>
        </el-table-column>

        <el-table-column label="市盈率" width="90" align="right">
          <template #default="{ row }"><span class="mono muted">{{ fmtNum(row.pe) }}</span></template>
        </el-table-column>

        <el-table-column label="行情时间" width="120" align="right">
          <template #default="{ row }"><span class="mono muted-2 time-cell">{{ fmtQuoteTime(row.time) }}</span></template>
        </el-table-column>

        <el-table-column label="" width="70" align="center" fixed="right">
          <template #default="{ row }">
            <el-button link type="danger" :icon="Delete" @click.stop="removeSymbol(row.symbol)" />
          </template>
        </el-table-column>

        <template #empty>
          <el-empty description="暂无自选股,在上方搜索添加" :image-size="80" />
        </template>
      </el-table>
    </div>

    <!-- ── 日K线 ── -->
    <div v-if="selected" class="panel kline-panel">
      <div class="panel-pad kline-head">
        <div>
          <span class="kline-title">{{ selected.name }}</span>
          <span class="mono muted kline-symbol">{{ selected.symbol }}</span>
          <span class="tag" :class="trendTagClass(selected)">{{ sign(selected.changePct) }}{{ selected.changePct.toFixed(2) }}%</span>
        </div>
        <div class="kline-head-right">
          <el-button size="small" :icon="Download" @click="exportKline">导出K线</el-button>
          <el-tooltip content="技术指标需后端 API 数据源(DB 日K 计算)" placement="top">
            <el-switch
              v-model="showIndicators"
              active-text="指标面板"
              :disabled="source !== 'api' || !indicators.length"
              size="small"
            />
          </el-tooltip>
          <span class="muted-2">日K · 前复权 · 近 {{ kline.length }} 个交易日</span>
        </div>
      </div>

      <!-- 指标摘要卡(API 模式) -->
      <div v-if="latestInd" class="ind-summary panel-pad">
        <div class="ind-item"><span class="ind-label">MA5/10/20</span><span class="mono">{{ fmtNum(latestInd.ma5) }} / {{ fmtNum(latestInd.ma10) }} / {{ fmtNum(latestInd.ma20) }}</span></div>
        <div class="ind-item"><span class="ind-label">RSI6</span><span class="mono" :class="rsiClass(latestInd.rsi6)">{{ fmtNum(latestInd.rsi6) }}</span></div>
        <div class="ind-item"><span class="ind-label">MACD</span><span class="mono" :class="latestInd.macd >= 0 ? 'up' : 'down'">{{ fmtNum(latestInd.macd) }}</span></div>
        <div class="ind-item"><span class="ind-label">DIF/DEA</span><span class="mono">{{ fmtNum(latestInd.dif) }} / {{ fmtNum(latestInd.dea) }}</span></div>
        <div class="ind-item"><span class="ind-label">BOLL</span><span class="mono muted">{{ fmtNum(latestInd.boll_up) }} / {{ fmtNum(latestInd.boll_mid) }} / {{ fmtNum(latestInd.boll_low) }}</span></div>
        <div v-if="latestInd.signals?.length" class="ind-item signals">
          <span class="ind-label">信号</span>
          <span v-for="s in latestInd.signals" :key="s" class="tag tag-orange">{{ s }}</span>
        </div>
      </div>

      <div class="kline-body">
        <EChart v-if="kline.length" :option="klineOption" height="360px" />
        <div v-else-if="klineLoading" class="kline-loading">K线加载中…</div>
        <div v-else class="kline-loading">K线加载失败(部分市场可能不支持,可尝试切换数据源)</div>
      </div>

      <!-- ── 后端专属工具(仅后端API在线时) ── -->
      <section v-if="source === 'api' && backendOnline" class="panel api-tools">
        <div class="panel-pad api-tools-head">
          <h2>后端专属工具</h2>
          <span class="muted-2">策略回测 · 异动检测 · 数据维护(需后端 API 在线)</span>
        </div>
        <div class="panel-pad">
          <el-tabs>
            <!-- 策略回测 -->
            <el-tab-pane label="策略回测">
              <el-form :inline="true" class="bt-form">
                <el-form-item label="代码">
                  <el-input v-model="bt.symbol" placeholder="如 sh600519" style="width:150px" />
                </el-form-item>
                <el-form-item label="策略">
                  <el-select v-model="bt.strategy" style="width:150px">
                    <el-option label="MA 金叉/死叉" value="ma_cross" />
                    <el-option label="动量突破" value="momentum" />
                  </el-select>
                </el-form-item>
                <el-form-item label="区间(日)">
                  <el-input-number v-model="bt.days" :min="60" :max="750" :step="10" controls-position="right" style="width:120px" />
                </el-form-item>
                <template v-if="bt.strategy === 'ma_cross'">
                  <el-form-item label="短期均线">
                    <el-input-number v-model="bt.shortN" :min="2" :max="60" controls-position="right" style="width:110px" />
                  </el-form-item>
                  <el-form-item label="长期均线">
                    <el-input-number v-model="bt.longN" :min="5" :max="250" controls-position="right" style="width:110px" />
                  </el-form-item>
                </template>
                <template v-else>
                  <el-form-item label="观察期">
                    <el-input-number v-model="bt.lookback" :min="2" :max="60" controls-position="right" style="width:110px" />
                  </el-form-item>
                  <el-form-item label="触发%">
                    <el-input-number v-model="bt.threshold" :min="0.5" :max="20" :step="0.5" controls-position="right" style="width:110px" />
                  </el-form-item>
                  <el-form-item label="持有(日)">
                    <el-input-number v-model="bt.holdDays" :min="1" :max="30" controls-position="right" style="width:110px" />
                  </el-form-item>
                </template>
                <el-form-item>
                  <el-button type="primary" :loading="backtestRunning" @click="runBacktestNow">运行回测</el-button>
                </el-form-item>
              </el-form>

              <div v-if="backtestResult" class="bt-result">
                <div class="bt-stats">
                  <div class="bt-stat"><span>策略收益</span><b :class="backtestResult.stats.totalReturn >= 0 ? 'up' : 'down'">{{ sign(backtestResult.stats.totalReturn) }}{{ backtestResult.stats.totalReturn.toFixed(2) }}%</b></div>
                  <div class="bt-stat"><span>年化</span><b :class="backtestResult.stats.annualReturn >= 0 ? 'up' : 'down'">{{ sign(backtestResult.stats.annualReturn) }}{{ backtestResult.stats.annualReturn.toFixed(2) }}%</b></div>
                  <div class="bt-stat"><span>最大回撤</span><b class="down">{{ backtestResult.stats.maxDrawdown.toFixed(2) }}%</b></div>
                  <div class="bt-stat"><span>胜率</span><b>{{ backtestResult.stats.winRate.toFixed(1) }}%</b></div>
                  <div class="bt-stat"><span>交易次数</span><b>{{ backtestResult.stats.trades }}</b></div>
                  <div class="bt-stat"><span>买入持有</span><b :class="backtestResult.stats.buyAndHoldReturn >= 0 ? 'up' : 'down'">{{ sign(backtestResult.stats.buyAndHoldReturn) }}{{ backtestResult.stats.buyAndHoldReturn.toFixed(2) }}%</b></div>
                </div>
                <EChart :option="backtestOption" height="300px" />
              </div>
              <el-empty v-else description="运行回测后展示收益曲线" :image-size="70" />
            </el-tab-pane>

            <!-- 异动检测 -->
            <el-tab-pane label="异动检测">
              <div class="anom-head">
                <el-button type="primary" :loading="anomaliesLoading" @click="runAnomalies">检测当前自选异动</el-button>
                <span class="muted-2">放量 / 跳空 / 盘中拉升(基于后端实时扫描)</span>
              </div>
              <el-table :data="anomalies" stripe style="width:100%;margin-top:12px" v-loading="anomaliesLoading">
                <el-table-column label="代码" width="120">
                  <template #default="{ row }"><span class="mono">{{ row.symbol }}</span></template>
                </el-table-column>
                <el-table-column label="名称" prop="name" width="140" />
                <el-table-column label="涨跌幅" width="110" align="right">
                  <template #default="{ row }"><span class="mono" :class="row.change_pct > 0 ? 'up' : 'down'">{{ sign(row.change_pct) }}{{ (row.change_pct ?? 0).toFixed(2) }}%</span></template>
                </el-table-column>
                <el-table-column label="信号">
                  <template #default="{ row }">
                    <el-tag v-for="s in (row.signals || [])" :key="s" size="small" type="warning" effect="light" style="margin-right:6px">{{ s }}</el-tag>
                  </template>
                </el-table-column>
                <el-table-column label="说明" prop="detail" min-width="200" />
              </el-table>
            </el-tab-pane>

            <!-- 数据维护 -->
            <el-tab-pane label="数据维护">
              <div class="maint-head">
                <el-button type="primary" :loading="collecting" @click="manualCollect">手动触发采集(快照+日K)</el-button>
                <span class="muted-2">将当前自选写入数据库,供回测 / 指标 / 异动使用</span>
              </div>
            </el-tab-pane>
          </el-tabs>
        </div>
      </section>
    </div>

    <!-- ── Tushare 配置弹窗(页面级,不依赖是否选中股票) ── -->
    <el-dialog v-model="tushareDialog.visible" title="Tushare Pro 设置" width="480px" :close-on-click-modal="false">
      <el-alert type="info" :closable="false" show-icon class="ts-alert"
        title="Tushare 需后端代理"
        description="Token 仅保存在后端(数据库),不会暴露到浏览器。未注册可前往 tushare.pro 免费申请(实时行情需 120 积分以上)。" />
      <el-form label-width="90px" style="margin-top:14px">
        <el-form-item label="当前状态">
          <el-tag v-if="tushareConfig?.configured" type="success" effect="light">已配置{{ tushareConfig.tokenMasked ? '(' + tushareConfig.tokenMasked + ')' : '' }}</el-tag>
          <el-tag v-else type="info" effect="light">未配置</el-tag>
        </el-form-item>
        <el-form-item label="Token">
          <el-input v-model="tushareDialog.token" type="password" show-password placeholder="留空表示不修改" />
        </el-form-item>
        <el-form-item label="启用">
          <el-switch v-model="tushareDialog.enabled" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="tushareDialog.visible = false">取消</el-button>
        <el-button type="primary" :loading="tushareDialog.loading" @click="saveTushare">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import { ElMessage } from 'element-plus';
import { Delete, Download, Refresh, Search, Setting } from '@element-plus/icons-vue';
import EChart from '@/components/EChart.vue';
import {
  getRealtimeQuotes,
  getQuoteKline,
  getQuoteIndicators,
  pingHealth,
  getTushareConfig,
  saveTushareConfig,
  getTushareQuote,
  getTushareKline,
  fromTushareCode,
  getAnomalies,
  triggerQuoteCollect,
  runBacktest,
  type BacktestResult,
} from '@/api/modules/quotes';
import { exportCsv, stamp } from '@/utils/csv';
import {
  fetchQuotes,
  fetchTencentKline,
  searchStocks,
  normalizeSymbol,
  fmtVolume,
  fmtAmount,
  fmtNum,
  fmtQuoteTime,
  type Quote,
  type QuoteSource,
  type KlineItem,
} from '@/utils/quotes';
import type { EChartsOption } from 'echarts';

/* ── 自选股(localStorage 持久化) ── */
const STORAGE_KEY = 'zhilan_quotes_watchlist';
const DEFAULT_WATCHLIST = [
  'sh600519', // 贵州茅台(A股)
  'sz000001', // 平安银行(A股)
  'sz300750', // 宁德时代(A股创业板)
  'hk00700',  // 腾讯控股(港股)
  'hk03690',  // 美团-W(港股)
  'usAAPL',   // 苹果(美股)
  'usNVDA',   // 英伟达(美股)
  'usTSLA',   // 特斯拉(美股)
];

const watchlist = ref<string[]>(loadWatchlist());
function loadWatchlist(): string[] {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    const arr = saved ? JSON.parse(saved) : [];
    return Array.isArray(arr) && arr.length ? arr : [...DEFAULT_WATCHLIST];
  } catch {
    return [...DEFAULT_WATCHLIST];
  }
}
function persistWatchlist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(watchlist.value));
}

/* ── 状态 ── */
const rows = ref<Quote[]>([]);
const loading = ref(false);
const errorText = ref('');
/** 连续失败计数(用于自动暂停 + 降噪) */
let failCount = 0;
/** 是否已弹过"网络不可达"提示 */
let warned = false;
const lastUpdate = ref('');
const source = ref<'tencent' | 'eastmoney' | 'api' | 'tushare'>('tencent');
const autoRefresh = ref(true);

/* ── 后端在线状态(P0) ── */
const backendOnline = ref(true);
const backendChecking = ref(false);
let healthTimer: ReturnType<typeof setInterval> | null = null;
const needsBackend = computed(() => source.value === 'api' || source.value === 'tushare');

/* ── Tushare 配置(P1) ── */
const tushareConfig = ref<{ configured: boolean; enabled: boolean; tokenMasked?: string } | null>(null);
const tushareDialog = reactive({ visible: false, token: '', enabled: true, loading: false });
const tushareReady = computed(() => !!tushareConfig.value?.configured && tushareConfig.value?.enabled !== false);

/* ── 后端专属工具(P2) ── */
const bt = reactive({
  symbol: '',
  strategy: 'ma_cross' as 'ma_cross' | 'momentum',
  days: 250,
  shortN: 5,
  longN: 20,
  lookback: 10,
  threshold: 5,
  holdDays: 5,
});
const backtestResult = ref<BacktestResult | null>(null);
const backtestRunning = ref(false);
const anomalies = ref<any[]>([]);
const anomaliesLoading = ref(false);
const collecting = ref(false);
const refreshMs = ref(3000);
const keyword = ref('');
const selected = ref<Quote | null>(null);

/** 判断错误是否属于"网络/连接"类(DNS/跨境/代理) */
function isNetworkError(e: any): boolean {
  const msg = String(e?.message ?? '');
  return /NAME_NOT_RESOLVED|ERR_NETWORK|ERR_CONNECTION_REFUSED|ERR_INTERNET_DISCONNECTED|ERR_FAILED|fetch failed|NetworkError/i.test(msg);
}

/* ── 定时刷新 ── */
let timer: ReturnType<typeof setInterval> | null = null;

function restartTimer() {
  if (timer) clearInterval(timer);
  timer = null;
  if (autoRefresh.value) {
    timer = setInterval(() => fetchAll(false), refreshMs.value);
  }
}

async function fetchAll(showLoading = true) {
  if (loading.value) return; // 防重入
  if (watchlist.value.length === 0) {
    rows.value = [];
    return;
  }
  loading.value = showLoading;
  errorText.value = '';
  try {
    let quotes: Quote[] = [];
    if (source.value === 'api') {
      if (!backendOnline.value) {
        errorText.value = '后端 API 离线:请启动后端服务(cd apps/api && pnpm dev,需 MySQL)';
        return;
      }
      // 后端 API 模式:请求后端行情服务(直拉腾讯),需要登录态
      const res = await getRealtimeQuotes(watchlist.value.join(','));
      quotes = res.data ?? [];
    } else if (source.value === 'tushare') {
      if (!backendOnline.value) {
        errorText.value = '后端 API 离线:Tushare 需后端代理,请先启动后端';
        return;
      }
      if (!tushareReady.value) {
        errorText.value = 'Tushare 未配置 Token,点击「Tushare 设置」填入';
        tushareDialog.visible = true;
        return;
      }
      const items = await getTushareQuote(watchlist.value.join(','));
      quotes = items.map((it: any) => mapTushareQuote(it, fromTushareCode(it.ts_code)));
    } else {
      quotes = await fetchQuotes(watchlist.value, source.value as QuoteSource);
    }
    // 保序 + 去重(同一 symbol 只保留一条)
    const map = new Map<string, Quote>();
    quotes.forEach((q) => map.set(q.symbol, q));
    const order = watchlist.value.filter((s) => map.has(s));
    rows.value = order.map((s) => map.get(s)!).filter(Boolean);
    lastUpdate.value = new Date().toLocaleTimeString('zh-CN', { hour12: false });
    // 选中行数据同步更新
    if (selected.value) {
      const fresh = map.get(selected.value.symbol);
      if (fresh) selected.value = fresh;
    }
    // 成功 → 重置失败计数与警告标记
    failCount = 0;
    warned = false;
  } catch (e: any) {
    failCount++;
    const networkErr = isNetworkError(e);
    errorText.value = networkErr
      ? `行情接口不可达(${failCount} 次) · 网络不通/DNS 污染/被风控 · 建议切换数据源或检查代理`
      : (e?.message || '行情获取失败');
    // 弹窗降噪:手动刷新必弹;定时器只在首次或每 10 次弹一次
    if (showLoading || (!warned && failCount <= 3) || (failCount % 10 === 0)) {
      ElMessage.warning(networkErr ? '行情接口不可达,请检查网络或切换数据源' : errorText.value);
      warned = true;
    }
    // 连续 3 次失败自动暂停自动刷新,避免持续刷控制台
    if (networkErr && failCount >= 3 && autoRefresh.value) {
      autoRefresh.value = false;
      restartTimer();
      ElMessage.warning('已自动暂停自动刷新 · 修复网络后请手动刷新');
    }
  } finally {
    loading.value = false;
  }
}

/* ── 数据源切换 ── */
function onSourceChange() {
  const labels: Record<string, string> = {
    tencent: '腾讯直连',
    eastmoney: '东方财富直连',
    api: '后端 API',
    tushare: 'Tushare Pro',
  };
  if (source.value === 'api' || source.value === 'tushare') {
    checkBackend();
  }
  if (source.value === 'tushare' && !tushareReady.value) {
    openTushareConfig();
  }
  ElMessage.info(`已切换数据源:${labels[source.value] ?? source.value}`);
  fetchAll();
}

/* ── 导出 ── */
function exportTable() {
  if (!rows.value.length) {
    ElMessage.warning('暂无行情数据可导出');
    return;
  }
  exportCsv(
    `行情快照_${stamp()}`,
    ['代码', '名称', '最新价', '涨跌额', '涨跌幅%', '今开', '最高', '最低', '昨收', '成交量', '成交额', '换手率%', '市盈率', '更新时间'],
    rows.value.map((r) => [r.symbol, r.name, r.price, r.change, r.changePct, r.open, r.high, r.low, r.prevClose, r.volume, r.amount, r.turnoverRate, r.pe, fmtQuoteTime(r.time)]),
  );
  ElMessage.success('行情 CSV 已导出');
}

function exportKline() {
  if (!kline.value.length) {
    ElMessage.warning('暂无K线数据可导出');
    return;
  }
  exportCsv(
    `K线_${selected.value?.symbol ?? 'kline'}_${stamp()}`,
    ['日期', '开盘', '收盘', '最高', '最低', '成交量'],
    kline.value.map((k) => [k.date, k.open, k.close, k.high, k.low, k.volume]),
  );
  ElMessage.success('K线 CSV 已导出');
}

/* ── 搜索添加 ── */
async function querySearch(query: string, cb: (items: { value: string; symbol: string }[]) => void) {
  const q = query.trim();
  if (!q) return cb([]);
  try {
    const items = await searchStocks(q);
    cb(
      items.slice(0, 8).map((i) => ({
        value: `${i.name} (${i.symbol})`,
        symbol: i.symbol,
      })),
    );
  } catch {
    cb([]);
  }
}

function onSelectSearch(item: { symbol: string }) {
  addSymbol(item.symbol);
  keyword.value = '';
}

function handleAdd() {
  const k = keyword.value.trim();
  if (!k) return;
  const symbol = normalizeSymbol(k);
  if (symbol) {
    addSymbol(symbol);
    keyword.value = '';
  } else {
    // 不是标准代码格式,提示使用搜索下拉
    ElMessage.warning('未识别的代码格式,请从下拉建议中选择,或输入如 600519 / hk00700 / AAPL');
  }
}

function addSymbol(symbol: string) {
  if (watchlist.value.includes(symbol)) {
    ElMessage.info(`${symbol} 已在自选中`);
    return;
  }
  watchlist.value.push(symbol);
  persistWatchlist();
  ElMessage.success(`已添加 ${symbol}`);
  fetchAll();
}

function removeSymbol(symbol: string) {
  watchlist.value = watchlist.value.filter((s) => s !== symbol);
  persistWatchlist();
  if (selected.value?.symbol === symbol) selected.value = null;
  ElMessage.success(`已移除 ${symbol}`);
  fetchAll();
}

/* ── 日K线 ── */
const kline = ref<KlineItem[]>([]);
const klineLoading = ref(false);
/** 技术指标(后端 API 模式):points 与 kline 对齐 */
const indicators = ref<any[]>([]);
const latestInd = ref<any>(null);
const showIndicators = ref(true);

watch(selected, (q) => {
  if (!q) {
    kline.value = [];
    indicators.value = [];
    latestInd.value = null;
    return;
  }
  loadKline(q.symbol);
});

async function loadKline(symbol: string) {
  klineLoading.value = true;
  kline.value = [];
  indicators.value = [];
  latestInd.value = null;
  try {
    if (source.value === 'api') {
      // 后端 API 模式:请求后端 K 线(DB 优先)+ 技术指标
      const [kRes, indRes] = await Promise.all([
        getQuoteKline(symbol, 120),
        getQuoteIndicators(symbol, 120).catch(() => null),
      ]);
      kline.value = (kRes.data ?? []).map((k: any) => ({
        date: k.date,
        open: k.open,
        close: k.close,
        high: k.high,
        low: k.low,
        volume: k.volume,
      }));
      if (indRes?.data) {
        indicators.value = indRes.data.points ?? [];
        latestInd.value = indRes.data.latest ?? null;
      }
    } else if (source.value === 'tushare') {
      const items = await getTushareKline(symbol, 120);
      kline.value = items.map(mapTushareKline);
    } else {
      kline.value = await fetchTencentKline(symbol, 'day', 120);
    }
  } catch {
    kline.value = [];
  } finally {
    klineLoading.value = false;
  }
}

function onRowClick(row: Quote) {
  selected.value = selected.value?.symbol === row.symbol ? null : row;
}

/* ── 后端在线探测(P0) ── */
async function checkBackend() {
  backendChecking.value = true;
  try {
    await pingHealth();
    backendOnline.value = true;
  } catch {
    backendOnline.value = false;
  } finally {
    backendChecking.value = false;
  }
}

/* ── Tushare 配置交互(P1) ── */
async function openTushareConfig() {
  try {
    const res = await getTushareConfig();
    tushareConfig.value = (res as any).data ?? null;
    tushareDialog.enabled = tushareConfig.value?.enabled !== false;
    tushareDialog.token = '';
  } catch (e: any) {
    ElMessage.error(e.message || '读取 Tushare 配置失败');
  }
  tushareDialog.visible = true;
}

async function saveTushare() {
  tushareDialog.loading = true;
  try {
    const res = await saveTushareConfig({
      token: tushareDialog.token || undefined,
      enabled: tushareDialog.enabled,
    });
    tushareConfig.value = (res as any).data ?? null;
    tushareDialog.token = '';
    ElMessage.success('Tushare 配置已保存');
    if (tushareReady.value) {
      tushareDialog.visible = false;
      fetchAll();
    }
  } catch (e: any) {
    ElMessage.error(e.message || '保存失败');
  } finally {
    tushareDialog.loading = false;
  }
}

/* ── 后端专属工具(P2) ── */
async function runBacktestNow() {
  const sym = bt.symbol.trim() || selected.value?.symbol || watchlist.value[0];
  if (!sym) {
    ElMessage.warning('请先输入或选择股票代码');
    return;
  }
  backtestRunning.value = true;
  try {
    const res = await runBacktest({
      symbol: sym,
      strategy: bt.strategy,
      days: bt.days,
      shortN: bt.strategy === 'ma_cross' ? bt.shortN : undefined,
      longN: bt.strategy === 'ma_cross' ? bt.longN : undefined,
      lookback: bt.strategy === 'momentum' ? bt.lookback : undefined,
      threshold: bt.strategy === 'momentum' ? bt.threshold : undefined,
      holdDays: bt.strategy === 'momentum' ? bt.holdDays : undefined,
    });
    backtestResult.value = (res as any).data ?? null;
  } catch (e: any) {
    ElMessage.error(e.message || '回测失败');
  } finally {
    backtestRunning.value = false;
  }
}

const backtestOption = computed<EChartsOption>(() => {
  const r = backtestResult.value;
  if (!r) return {} as EChartsOption;
  const dates = r.equity.map((_, i) => String(i + 1));
  return {
    backgroundColor: 'transparent',
    animation: false,
    tooltip: { trigger: 'axis' },
    legend: { data: ['策略净值', '买入持有'], top: 4, left: 8 },
    grid: { left: 50, right: 20, top: 36, bottom: 30 },
    xAxis: { type: 'category', data: dates, axisLabel: { show: false }, axisLine: { lineStyle: { color: '#cbd5e1' } } },
    yAxis: { scale: true, splitLine: { lineStyle: { color: '#eef1f5' } } },
    series: [
      { name: '策略净值', type: 'line', data: r.equity, showSymbol: false, lineStyle: { width: 2, color: '#dc2626' } },
      { name: '买入持有', type: 'line', data: r.benchmark, showSymbol: false, lineStyle: { width: 1, color: '#3b82f6' } },
    ],
  } as any;
});

async function runAnomalies() {
  anomaliesLoading.value = true;
  try {
    const res = await getAnomalies(watchlist.value.join(','));
    anomalies.value = (res as any).data ?? [];
    if (!anomalies.value.length) ElMessage.info('当前自选无显著异动');
  } catch (e: any) {
    ElMessage.error(e.message || '异动检测失败');
  } finally {
    anomaliesLoading.value = false;
  }
}

async function manualCollect() {
  collecting.value = true;
  try {
    const res = await triggerQuoteCollect(watchlist.value);
    const d = (res as any).data ?? {};
    ElMessage.success(`采集完成:快照 ${d.snapshots ?? 0} 条 · 日K ${d.klines ?? 0} 条`);
  } catch (e: any) {
    ElMessage.error(e.message || '采集失败');
  } finally {
    collecting.value = false;
  }
}

/* ── Tushare 字段映射 ── */
function mapTushareQuote(item: any, symbol: string): Quote {
  const price = Number(item.price) || 0;
  const prevClose = Number(item.pre_close) || 0;
  const lower = symbol.toLowerCase();
  const market = lower.startsWith('hk') ? 'HK' : lower.startsWith('us') ? 'US' : 'A';
  return {
    symbol,
    code: symbol.replace(/^(sh|sz|bj|hk|us)/i, '').toUpperCase(),
    name: item.name || symbol,
    market,
    price,
    prevClose,
    open: Number(item.open) || 0,
    high: Number(item.high) || 0,
    low: Number(item.low) || 0,
    change: price - prevClose,
    changePct: Number(item.pct_chg) || 0,
    volume: Number(item.vol) || 0,
    amount: Number(item.amount) || 0,
    turnoverRate: Number(item.turnover_rate) || 0,
    pe: Number(item.pe) || 0,
    pb: Number(item.pb) || 0,
    marketCap: Number(item.total_mv) || 0,
    amplitude: Number(item.amplitude) || 0,
    time: `${item.date || ''} ${item.time || ''}`.trim(),
  };
}

function mapTushareKline(item: any): KlineItem {
  return {
    date: String(item.trade_date),
    open: Number(item.open),
    close: Number(item.close),
    high: Number(item.high),
    low: Number(item.low),
    volume: Number(item.vol) || 0,
  };
}

/* ── K线图表配置(红涨绿跌) ── */
function calcMA(data: KlineItem[], n: number): (number | null)[] {
  return data.map((_, i) => {
    if (i < n - 1) return null;
    const slice = data.slice(i - n + 1, i + 1);
    return Number((slice.reduce((s, d) => s + d.close, 0) / n).toFixed(2));
  });
}

const klineOption = computed<EChartsOption>(() => {
  const data = kline.value;
  const dates = data.map((d) => d.date);
  const candles = data.map((d) => [d.open, d.close, d.low, d.high]);
  const vols = data.map((d, i) => ({
    value: d.volume,
    itemStyle: { color: d.close >= d.open ? '#ef4444' : '#10b981' },
  }));
  // 指标面板是否可用(仅后端 API 模式且有数据)
  const indOn = showIndicators.value && indicators.value.length === data.length;
  const ind = indOn ? indicators.value : [];
  // 指标提取(无指标时为 null 序列)
  const pick = (key: string) =>
    ind.length ? ind.map((p) => (p[key] === null || p[key] === undefined ? null : p[key])) : [];
  const bollUp = pick('boll_up');
  const bollMid = pick('boll_mid');
  const bollLow = pick('boll_low');
  const rsi6 = pick('rsi6');
  const macdVals = pick('macd');
  const dif = pick('dif');
  const dea = pick('dea');

  const gridCount = indOn ? 4 : 2;
  return {
    backgroundColor: 'transparent',
    animation: false,
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'cross' },
      formatter: (params: any) => {
        const arr = Array.isArray(params) ? params : [params];
        const idx = arr[0]?.dataIndex ?? 0;
        const d = data[idx];
        if (!d) return '';
        const mk = selected.value?.market ?? 'A';
        const p = ind[idx];
        let lines = [
          `<b>${d.date}</b>`,
          `开 ${d.open.toFixed(2)}　收 ${d.close.toFixed(2)}`,
          `高 ${d.high.toFixed(2)}　低 ${d.low.toFixed(2)}`,
          `量 ${fmtVolume(d.volume, mk)}　额 ${fmtAmount(d.volume * d.close, mk)}`,
        ];
        if (p) {
          lines.push(`RSI6 ${p.rsi6 ?? '-'}　MACD ${p.macd ?? '-'}`);
          lines.push(`DIF ${p.dif ?? '-'}　DEA ${p.dea ?? '-'}`);
        }
        return lines.join('<br/>');
      },
    },
    legend: {
      data: indOn ? ['日K', 'MA5', 'MA10', 'MA20', 'BOLL', 'RSI6', 'MACD', 'DIF', 'DEA'] : ['日K', 'MA5', 'MA10', 'MA20'],
      top: 4,
      left: 8,
      itemWidth: 14,
      itemHeight: 8,
    },
    grid: indOn
      ? [
          { left: 60, right: 24, top: 36, height: '42%' },
          { left: 60, right: 24, top: '57%', height: '12%' },
          { left: 60, right: 24, top: '73%', height: '11%' },
          { left: 60, right: 24, top: '88%', height: '11%' },
        ]
      : [
          { left: 60, right: 24, top: 36, height: '54%' },
          { left: 60, right: 24, top: '74%', height: '16%' },
        ],
    xAxis: [0, 1, 2, 3].slice(0, gridCount).map((i) => ({
      type: 'category' as const,
      gridIndex: i,
      data: dates,
      axisLabel: { show: i === gridCount - 1 },
      axisLine: { lineStyle: { color: '#cbd5e1' } },
    })),
    yAxis: [
      { scale: true, splitLine: { lineStyle: { color: '#eef1f5' } } },
      { gridIndex: 1, scale: true, splitNumber: 2, splitLine: { show: false }, axisLabel: { show: false } },
      ...(indOn
        ? [
            { gridIndex: 2, min: 0, max: 100, splitNumber: 2, splitLine: { lineStyle: { color: '#eef1f5' } }, axisLabel: { show: false } },
            { gridIndex: 3, scale: true, splitNumber: 2, splitLine: { show: false }, axisLabel: { show: false } },
          ]
        : []),
    ],
    dataZoom: [
      { type: 'inside', xAxisIndex: [0, 1, 2, 3].slice(0, gridCount), start: 55, end: 100 },
    ],
    series: [
      {
        name: '日K',
        type: 'candlestick',
        data: candles,
        itemStyle: {
          color: '#ef4444',        // 阳线(涨)红
          color0: '#10b981',       // 阴线(跌)绿
          borderColor: '#ef4444',
          borderColor0: '#10b981',
        },
      },
      { name: 'MA5', type: 'line', data: calcMA(data, 5), smooth: true, showSymbol: false, lineStyle: { width: 1, color: '#f59e0b' } },
      { name: 'MA10', type: 'line', data: calcMA(data, 10), smooth: true, showSymbol: false, lineStyle: { width: 1, color: '#3b82f6' } },
      { name: 'MA20', type: 'line', data: calcMA(data, 20), smooth: true, showSymbol: false, lineStyle: { width: 1, color: '#8b5cf6' } },
      ...(indOn
        ? [
            { name: 'BOLL', type: 'line', data: bollUp, smooth: true, showSymbol: false, lineStyle: { width: 1, color: '#94a3b8', type: 'dashed' as const } },
            { name: 'BOLL', type: 'line', data: bollMid, smooth: true, showSymbol: false, lineStyle: { width: 1, color: '#64748b' } },
            { name: 'BOLL', type: 'line', data: bollLow, smooth: true, showSymbol: false, lineStyle: { width: 1, color: '#94a3b8', type: 'dashed' as const } },
          ]
        : []),
      { name: '成交量', type: 'bar', xAxisIndex: 1, yAxisIndex: 1, data: vols, barWidth: '60%' },
      ...(indOn
        ? [
            { name: 'RSI6', type: 'line', xAxisIndex: 2, yAxisIndex: 2, data: rsi6, smooth: true, showSymbol: false, lineStyle: { width: 1, color: '#8b5cf6' } },
            { name: 'MACD', type: 'bar', xAxisIndex: 3, yAxisIndex: 3, data: macdVals, barWidth: '50%' },
            { name: 'DIF', type: 'line', xAxisIndex: 3, yAxisIndex: 3, data: dif, showSymbol: false, lineStyle: { width: 1, color: '#f59e0b' } },
            { name: 'DEA', type: 'line', xAxisIndex: 3, yAxisIndex: 3, data: dea, showSymbol: false, lineStyle: { width: 1, color: '#3b82f6' } },
          ]
        : []),
    ] as any,
  };
});

/* ── 展示工具 ── */
const marketLabelMap: Record<string, string> = { A: 'A股', HK: '港股', US: '美股' };
const marketLabel = (m: string) => marketLabelMap[m] ?? m;
const mktClass = (m: string) => (m === 'HK' ? 'tag-orange' : m === 'US' ? 'tag-purple' : 'tag-blue');
const sign = (v: number) => (v > 0 ? '+' : '');
const trendClass = (row: Quote) => (row.changePct > 0 ? 'up' : row.changePct < 0 ? 'down' : 'flat');
const trendTagClass = (row: Quote) => (row.changePct > 0 ? 'tag-red' : row.changePct < 0 ? 'tag-green' : 'tag-gray');

/** 涨跌幅 → 进度条宽度(以 ±5% 为满幅) */
function pctBarWidth(pct: number): string {
  const w = Math.min(Math.abs(pct) / 5, 1) * 100;
  return `${Math.max(w, 3)}%`;
}

/** RSI 着色:超买红 / 超卖绿 */
function rsiClass(v: number | null | undefined): string {
  if (v === null || v === undefined) return 'flat';
  if (v > 70) return 'up';
  if (v < 30) return 'down';
  return 'flat';
}

/* ── 生命周期 ── */
onMounted(() => {
  fetchAll();
  restartTimer();
  checkBackend();
  healthTimer = setInterval(checkBackend, 15000);
  // 本地存储变化(多标签页)同步
  window.addEventListener('storage', onStorage);
});
onUnmounted(() => {
  if (timer) clearInterval(timer);
  if (healthTimer) clearInterval(healthTimer);
  window.removeEventListener('storage', onStorage);
});
function onStorage(e: StorageEvent) {
  if (e.key === STORAGE_KEY) {
    watchlist.value = loadWatchlist();
    fetchAll();
  }
}
</script>

<style scoped>
.toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.toolbar-divider {
  width: 1px;
  height: 22px;
  background: var(--c-border);
  margin: 0 2px;
}
.update-time {
  margin-left: 10px;
  font-weight: 500;
  color: #059669;
}

.table-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  border-bottom: 1px solid var(--c-border);
}
.search-area {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.stock-search {
  width: 320px;
}
.search-ico {
  color: var(--c-text-3);
}
.tip {
  font-size: 12px;
}
.count-info {
  display: flex;
  align-items: center;
  gap: 8px;
}
.err-tag {
  max-width: 320px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 股票名 */
.stock-cell {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.stock-name {
  font-weight: 600;
  color: var(--c-text);
}
.stock-code {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
}
.mkt-tag {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 4px;
  font-weight: 600;
  line-height: 16px;
}
.tag-blue { background: #e0ecff; color: #1d4ed8; }
.tag-orange { background: #fdeccb; color: #c2740a; }
.tag-purple { background: #ece4ff; color: #6d28d9; }

/* 价格 / 涨跌 */
.price {
  font-size: 16px;
  font-weight: 700;
}
.up { color: #dc2626; }
.down { color: #059669; }
.flat { color: var(--c-text-2); }

.pct-cell {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  width: 100%;
  height: 26px;
  padding: 0 8px;
  border-radius: 6px;
  overflow: hidden;
}
.pct-bar {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  opacity: 0.12;
  border-radius: 6px;
}
.pct-bar.up { background: #dc2626; }
.pct-bar.down { background: #059669; }
.pct-text {
  position: relative;
  font-weight: 600;
  font-size: 13px;
}

.time-cell {
  font-size: 12px;
}

/* K线卡片 */
.kline-panel {
  margin-top: 18px;
}
.kline-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  border-bottom: 1px solid var(--c-border);
}
.kline-head-right {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
/* 指标摘要卡 */
.ind-summary {
  display: flex;
  align-items: center;
  gap: 20px;
  flex-wrap: wrap;
  border-bottom: 1px solid var(--c-border);
  padding: 12px 16px;
}
.ind-item {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
}
.ind-label {
  color: var(--c-text-3);
  font-size: 12px;
}
.ind-item .signals {
  gap: 4px;
}
.tag-orange { background: #fdeccb; color: #c2740a; }
.kline-title {
  font-size: 16px;
  font-weight: 700;
  margin-right: 10px;
}
.kline-symbol {
  margin-right: 10px;
  font-size: 13px;
}
.kline-body {
  padding: 12px 16px 16px;
}
.kline-loading {
  height: 360px;
  display: grid;
  place-items: center;
  color: var(--c-text-3);
  font-size: 13px;
}

:deep(.el-table__row) {
  cursor: pointer;
}

/* 后端状态指示 */
.backend-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--c-border);
}
.backend-status.ok { color: #059669; }
.backend-status.down { color: #dc2626; }
.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #94a3b8;
}
.backend-status.ok .status-dot { background: #10b981; box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.18); }
.backend-status.down .status-dot { background: #ef4444; box-shadow: 0 0 0 3px rgba(239, 68, 68, 0.18); }
.backend-alert { margin-bottom: 14px; }

/* 后端专属工具 */
.api-tools { margin-top: 18px; }
.api-tools-head {
  display: flex;
  align-items: baseline;
  gap: 10px;
  border-bottom: 1px solid var(--c-border);
}
.api-tools-head h2 { font-size: 16px; font-weight: 700; margin: 0; }
.bt-form { flex-wrap: wrap; }
.bt-result { margin-top: 16px; }
.bt-stats { display: flex; flex-wrap: wrap; gap: 14px 28px; margin-bottom: 12px; }
.bt-stat { display: flex; flex-direction: column; gap: 2px; }
.bt-stat span { font-size: 12px; color: var(--c-text-3); }
.bt-stat b { font-size: 18px; font-weight: 700; font-variant-numeric: tabular-nums; }
.anom-head, .maint-head { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.ts-alert { margin-bottom: 4px; }
</style>
