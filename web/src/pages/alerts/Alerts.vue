<!--
  价格告警管理页
  功能:创建价格/涨跌幅阈值告警、启停、删除、手动扫描
  后端:modules/alerts(定时每分钟扫描,触发后推送)
-->
<template>
  <div class="alerts-page">
    <div class="page-head">
      <div>
        <h1>价格告警</h1>
        <p class="subtitle">设置股票价格/涨跌幅阈值,触发后推送通知 · 后端每分钟自动扫描 · 支持企业微信机器人</p>
      </div>
      <div class="head-actions">
        <el-button :icon="Bell" @click="openNotifyConfig">通知设置</el-button>
        <el-button :icon="Download" @click="exportAlerts">导出</el-button>
        <el-button :icon="Search" @click="runCheck" :loading="checking">立即扫描</el-button>
        <el-button type="primary" :icon="Plus" @click="openCreate">新建告警</el-button>
      </div>
    </div>

    <div class="panel">
      <el-table v-loading="loading" :data="alerts" stripe style="width: 100%">
        <el-table-column label="股票" min-width="180">
          <template #default="{ row }">
            <div class="stock-cell">
              <div class="stock-name">{{ row.name || row.symbol }}</div>
              <div class="stock-code mono muted-2">{{ row.symbol }}</div>
            </div>
          </template>
        </el-table-column>

        <el-table-column label="条件" min-width="160">
          <template #default="{ row }">
            <el-tag size="small" :type="typeTag(row.alert_type)" effect="light">
              {{ typeLabel(row.alert_type) }}
            </el-tag>
            <span class="mono threshold">{{ row.threshold }}{{ row.alert_type.startsWith('pct') ? '%' : '' }}</span>
          </template>
        </el-table-column>

        <el-table-column label="状态" width="90" align="center">
          <template #default="{ row }">
            <el-switch :model-value="row.is_enabled" @change="(v: boolean) => onToggle(row, v)" />
          </template>
        </el-table-column>

        <el-table-column label="触发次数" width="90" align="center">
          <template #default="{ row }">
            <span class="mono">{{ row.trigger_count }}</span>
          </template>
        </el-table-column>

        <el-table-column label="最后触发" width="160" align="center">
          <template #default="{ row }">
            <span v-if="row.triggered_at" class="mono muted">{{ fmtTime(row.triggered_at) }}</span>
            <span v-else class="muted-2">—</span>
          </template>
        </el-table-column>

        <el-table-column label="通知渠道" min-width="140">
          <template #default="{ row }">
            <span class="tag" :class="channelClass(row.notify_channel)">
              {{ channelLabel(row.notify_channel) }}
            </span>
          </template>
        </el-table-column>

        <el-table-column label="操作" width="90" align="center">
          <template #default="{ row }">
            <el-button link type="primary" :icon="Edit" @click="openEdit(row)" />
            <el-button link type="danger" :icon="Delete" @click="onDelete(row)" />
          </template>
        </el-table-column>

        <template #empty>
          <el-empty description="暂无告警,点击右上角「新建告警」创建" :image-size="80" />
        </template>
      </el-table>
    </div>

    <!-- 新建 / 编辑 弹窗 -->
    <el-dialog
      v-model="dialogVisible"
      :title="editing ? '编辑告警' : '新建告警'"
      width="520px"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
      class="alert-dialog"
    >
      <el-form :model="form" label-width="96px" label-position="left" size="default">
        <el-form-item label="股票代码" required>
          <el-input v-model="form.symbol" placeholder="如 600519 / hk00700 / AAPL / 茅台" clearable />
          <div class="form-tip">支持代码或名称;美股请输代码,如 AAPL</div>
        </el-form-item>

        <el-form-item label="条件类型" required>
          <el-select v-model="form.alertType" style="width: 100%">
            <el-option label="价格向上突破(现价 ≥ 阈值)" value="price_up" />
            <el-option label="价格向下跌破(现价 ≤ 阈值)" value="price_down" />
            <el-option label="涨幅达到(涨跌幅 ≥ 阈值%)" value="pct_up" />
            <el-option label="跌幅达到(涨跌幅 ≤ 阈值%)" value="pct_down" />
          </el-select>
        </el-form-item>

        <el-form-item label="阈值" required>
          <el-input-number v-model="form.threshold" :precision="2" :step="0.5" style="width: 100%" />
          <div class="form-tip">
            {{ form.alertType?.startsWith('pct') ? '单位:%(如 5 表示涨跌超 5%)' : '单位:价格(如 1300)' }}
          </div>
        </el-form-item>

        <el-form-item label="通知渠道">
          <el-select v-model="form.notifyChannel" style="width: 100%">
            <el-option label="仅记录日志" value="log" />
            <el-option label="企业微信机器人" value="wecom" />
            <el-option label="邮件" value="email" />
          </el-select>
        </el-form-item>

        <el-form-item v-if="form.notifyChannel === 'wecom'" label="Webhook">
          <el-input v-model="form.notifyTarget" placeholder="https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=xxx" />
          <div class="form-tip">企业微信群机器人完整 Webhook 地址</div>
        </el-form-item>

        <el-form-item v-if="form.notifyChannel === 'email'" label="收件人">
          <el-input v-model="form.notifyTarget" placeholder="收件人邮箱,多个用逗号分隔;留空使用通知设置中的默认收件人" />
          <div class="form-tip">邮件推送需先在「通知设置」中配置 SMTP</div>
        </el-form-item>
      </el-form>

      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="onSave">保存</el-button>
      </template>
    </el-dialog>

    <!-- 通知设置 -->
    <el-dialog
      v-model="notifyVisible"
      title="通知设置"
      width="560px"
      align-center
      destroy-on-close
      :close-on-click-modal="false"
      class="alert-dialog"
    >
      <el-form :model="notifyForm" label-width="110px" label-position="left" size="default">
        <el-divider content-position="left">企业微信</el-divider>
        <el-form-item label="群机器人 Webhook">
          <el-input v-model="notifyForm.wecom_webhook" placeholder="https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=xxx" />
          <div class="form-tip">配置后,告警可通过「企业微信」渠道推送</div>
        </el-form-item>

        <el-divider content-position="left">邮件 SMTP(QQ/163 需授权码)</el-divider>
        <el-form-item label="SMTP 主机">
          <el-input v-model="notifyForm.smtp.host" placeholder="如 smtp.qq.com" />
        </el-form-item>
        <el-form-item label="端口">
          <el-input-number v-model="notifyForm.smtp.port" :min="1" :max="65535" style="width: 140px" />
          <span class="muted-2 smtp-port-hint">465=SSL 直连(默认) / 587=STARTTLS</span>
        </el-form-item>
        <el-form-item label="邮箱账号">
          <el-input v-model="notifyForm.smtp.user" placeholder="发件邮箱,如 xxx@qq.com" />
        </el-form-item>
        <el-form-item label="授权码">
          <el-input v-model="notifyForm.smtp.pass" type="password" show-password placeholder="邮箱 SMTP 授权码(非登录密码)" />
        </el-form-item>
        <el-form-item label="默认收件人">
          <el-input v-model="notifyForm.smtp.to" placeholder="收件邮箱,多个逗号分隔" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="notifyVisible = false">取消</el-button>
        <el-button type="primary" :loading="savingNotify" @click="onSaveNotify">保存设置</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Bell, Delete, Download, Edit, Plus, Search } from '@element-plus/icons-vue';
import {
  getAlerts,
  createAlert,
  updateAlert,
  toggleAlert,
  deleteAlert,
  checkAlerts,
  getNotifyConfig,
  saveNotifyConfig,
} from '@/api/modules/quotes';
import type { PriceAlert } from '@/types';
import { exportCsv, stamp } from '@/utils/csv';
import { bus } from '@/utils/event-bus';

const alerts = ref<PriceAlert[]>([]);
const loading = ref(false);
const checking = ref(false);
const saving = ref(false);
const dialogVisible = ref(false);
const editing = ref<PriceAlert | null>(null);

/* ── 通知设置(提前声明,供 watch 引用) ── */
const notifyVisible = ref(false);
const savingNotify = ref(false);
const notifyForm = ref({
  wecom_webhook: '',
  smtp: { host: '', port: 465, user: '', pass: '', to: '' },
});

const form = ref({
  symbol: '',
  alertType: 'price_up' as 'price_up' | 'price_down' | 'pct_up' | 'pct_down',
  threshold: 0,
  notifyChannel: 'log' as 'log' | 'wecom' | 'email',
  notifyTarget: '',
});

async function openNotifyConfig() {
  notifyVisible.value = true;
  try {
    const res = await getNotifyConfig();
    const d = res.data ?? {};
    notifyForm.value = {
      wecom_webhook: d.wecom_webhook ?? '',
      smtp: {
        host: d.smtp?.host ?? '',
        port: Number(d.smtp?.port ?? 465),
        user: d.smtp?.user ?? '',
        pass: d.smtp?.pass ?? '',
        to: d.smtp?.to ?? '',
      },
    };
  } catch (e: any) {
    ElMessage.error(e?.message || '读取通知配置失败');
  }
}

async function onSaveNotify() {
  savingNotify.value = true;
  try {
    await saveNotifyConfig({
      wecom_webhook: notifyForm.value.wecom_webhook,
      smtp: {
        host: notifyForm.value.smtp.host,
        port: notifyForm.value.smtp.port,
        user: notifyForm.value.smtp.user,
        pass: notifyForm.value.smtp.pass,
        to: notifyForm.value.smtp.to,
      },
    });
    ElMessage.success('通知设置已保存');
    notifyVisible.value = false;
  } catch (e: any) {
    ElMessage.error(e?.message || '保存失败');
  } finally {
    savingNotify.value = false;
  }
}

/* ── 列表 ── */
async function load() {
  loading.value = true;
  try {
    const res = await getAlerts();
    alerts.value = res.data ?? [];
  } catch (e: any) {
    ElMessage.error(e?.message || '告警列表加载失败');
  } finally {
    loading.value = false;
  }
}

/* ── 弹窗 ── */
function openCreate() {
  editing.value = null;
  form.value = { symbol: '', alertType: 'price_up', threshold: 0, notifyChannel: 'log', notifyTarget: '' };
  dialogVisible.value = true;
}

function openEdit(row: PriceAlert) {
  editing.value = row;
  form.value = {
    symbol: row.symbol,
    alertType: row.alert_type,
    threshold: row.threshold,
    notifyChannel: row.notify_channel ?? 'log',
    notifyTarget: row.notify_target ?? '',
  };
  dialogVisible.value = true;
}

async function onSave() {
  if (!form.value.symbol.trim()) {
    ElMessage.warning('请输入股票代码');
    return;
  }
  saving.value = true;
  try {
    if (editing.value) {
      await updateAlert(editing.value.id, {
        symbol: form.value.symbol,
        alertType: form.value.alertType,
        threshold: form.value.threshold,
        notifyChannel: form.value.notifyChannel,
        notifyTarget: form.value.notifyTarget,
      });
      ElMessage.success('告警已更新');
    } else {
      await createAlert({
        symbol: form.value.symbol,
        alertType: form.value.alertType,
        threshold: form.value.threshold,
        notifyChannel: form.value.notifyChannel,
        notifyTarget: form.value.notifyTarget,
      });
      ElMessage.success('告警已创建,后台每分钟自动扫描');
    }
    dialogVisible.value = false;
    load();
  } catch (e: any) {
    ElMessage.error(e?.message || '保存失败');
  } finally {
    saving.value = false;
  }
}

/* ── 操作 ── */
async function onToggle(row: PriceAlert, enabled: boolean) {
  try {
    await toggleAlert(row.id, enabled);
    row.is_enabled = enabled;
    ElMessage.success(enabled ? '已启用' : '已停用');
  } catch (e: any) {
    ElMessage.error(e?.message || '操作失败');
  }
}

async function onDelete(row: PriceAlert) {
  try {
    await ElMessageBox.confirm(`确认删除「${row.name || row.symbol}」的告警?`, '删除确认', { type: 'warning' });
    await deleteAlert(row.id);
    ElMessage.success('已删除');
    load();
  } catch {
    /* 取消 */
  }
}

async function runCheck() {
  checking.value = true;
  try {
    const res = await checkAlerts();
    const r = res.data ?? {};
    ElMessage.success(`扫描完成:检查 ${r.checked ?? 0} 条,触发 ${r.triggered ?? 0} 条`);
    load();
  } catch (e: any) {
    ElMessage.error(e?.message || '扫描失败');
  } finally {
    checking.value = false;
  }
}

function exportAlerts() {
  if (!alerts.value.length) {
    ElMessage.warning('暂无告警可导出');
    return;
  }
  exportCsv(
    `价格告警_${stamp()}`,
    ['代码', '名称', '条件', '阈值', '状态', '触发次数', '最后触发', '通知渠道'],
    alerts.value.map((a) => [
      a.symbol,
      a.name ?? '',
      typeLabel(a.alert_type),
      a.threshold + (a.alert_type.startsWith('pct') ? '%' : ''),
      a.is_enabled ? '启用' : '停用',
      a.trigger_count,
      a.triggered_at ? fmtTime(a.triggered_at) : '',
      channelLabel(a.notify_channel),
    ]),
  );
  ElMessage.success('告警列表已导出');
}

/* ── 展示工具 ── */
const typeLabelMap: Record<string, string> = {
  price_up: '价格 ≥',
  price_down: '价格 ≤',
  pct_up: '涨幅 ≥',
  pct_down: '跌幅 ≤',
};
const typeLabel = (t: string) => typeLabelMap[t] ?? t;
const typeTag = (t: string) => (t.includes('up') ? 'danger' : 'success');

const channelLabelMap: Record<string, string> = {
  wecom: '企业微信',
  email: '邮件',
  log: '仅日志',
};
const channelLabel = (c?: string) => channelLabelMap[c ?? 'log'] ?? c ?? '仅日志';
const channelClass = (c?: string) =>
  c === 'wecom' ? 'tag-green' : c === 'email' ? 'tag-blue' : 'tag-gray';

function fmtTime(t: string): string {
  if (!t) return '—';
  const d = new Date(t);
  if (isNaN(d.getTime())) return t;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

onMounted(() => {
  load();
  // 监听顶栏"通知设置"菜单:跳转过来后自动打开弹窗
  bus.on('open:notify-config', openNotifyConfig);
});
</script>

<style scoped>
.head-actions {
  display: flex;
  gap: 10px;
}
.stock-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.stock-name {
  font-weight: 600;
}
.stock-code {
  font-size: 12px;
}
.threshold {
  margin-left: 8px;
  font-weight: 600;
  color: var(--c-text);
}

/* 弹窗紧凑化样式见 style.css(.alert-dialog 全局规则,绕开 Vue scoped) */
.form-tip {
  font-size: 12px;
  color: var(--c-text-2);
  line-height: 1.5;
  margin-top: 4px;
}
.tag-green { background: #d6f5e8; color: #059669; }
.tag-gray { background: #eef1f5; color: #64748b; }
.tag-blue { background: #e0ecff; color: #1d4ed8; }
</style>
