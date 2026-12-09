/**
 * 价格告警服务
 * - PriceAlert CRUD(股票 + 阈值类型 + 通知渠道)
 * - 定时扫描:取启用的告警 → 实时拉取行情 → 判断触发 → 更新状态 + 推送
 * - 扫描间隔从 system_configs.extra.alert_check_interval 读取(默认 60 秒,可配置)
 *
 * 阈值类型:
 *   price_up   : 现价 >= 阈值(价格向上突破)
 *   price_down : 现价 <= 阈值(价格向下跌破)
 *   pct_up     : 涨跌幅 >= 阈值(如 5 = 涨超 5%)
 *   pct_down   : 涨跌幅 <= 阈值(如 -5 = 跌超 5%)
 *
 * 通知渠道:
 *   wecom : 企业微信群机器人 Webhook(notify_target 填完整 webhook URL)
 *   email : SMTP 邮件(notify_target 填收件人,SMTP 在通知设置中配置)
 *   log   : 仅写日志(默认,便于验证)
 */

import { Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { CronRegistryService } from '../../common/crons/cron-registry.service.js';
import { QuotesService, CRON_DEFAULTS } from '../quotes/quotes.service.js';

export interface CreateAlertDto {
  symbol: string;
  name?: string;
  alertType: 'price_up' | 'price_down' | 'pct_up' | 'pct_down';
  threshold: number;
  notifyChannel?: 'wecom' | 'email' | 'log';
  notifyTarget?: string;
}

/** 触发冷却时间(毫秒):同一告警 30 分钟内不重复推送 */
const COOLDOWN_MS = 30 * 60 * 1000;

@Injectable()
export class AlertsService implements OnModuleInit {
  private readonly logger = new Logger(AlertsService.name);
  private checking = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly scheduler: SchedulerRegistry,
    private readonly quotesService: QuotesService,
    private readonly cronRegistry: CronRegistryService,
  ) {}

  /** 注册定时扫描(动态 interval,读配置) */
  async onModuleInit() {
    this.cronRegistry.register(() => this.reloadCron());
    await this.reloadCron();
  }

  /** 重载扫描间隔(配置变更后调用) */
  async reloadCron(): Promise<void> {
    try { this.scheduler.deleteInterval('alert-check'); } catch { /* ignore */ }
    const row = await this.prisma.systemConfig.findUnique({ where: { id: 'default' } });
    const extra = (row?.extra as any) ?? {};
    const intervalSec = Number(extra.alert_check_interval ?? CRON_DEFAULTS.alert_check_interval);
    this.scheduler.addInterval('alert-check', setInterval(
      () => { void this.cronCheck(); },
      intervalSec * 1000,
    ));
    this.logger.log(`告警扫描已配置: 每 ${intervalSec} 秒`);
  }

  /* ══════════════════════ CRUD ══════════════════════ */

  async findAll() {
    const rows = await this.prisma.priceAlert.findMany({ orderBy: { created_at: 'desc' } });
    return rows.map((r) => ({
      ...r,
      // 附带当前市场快照(便于前端直接展示最新价)
      current: undefined,
    }));
  }

  async create(dto: CreateAlertDto) {
    const symbol = this.quotesService.normalizeSymbol(dto.symbol);
    if (!symbol) throw new NotFoundException(`无法识别代码: ${dto.symbol}`);
    return this.prisma.priceAlert.create({
      data: {
        symbol,
        name: dto.name ?? symbol,
        alert_type: dto.alertType,
        threshold: dto.threshold,
        notify_channel: dto.notifyChannel ?? 'log',
        notify_target: dto.notifyTarget ?? null,
      },
    });
  }

  async update(id: string, dto: Partial<CreateAlertDto>) {
    const exist = await this.prisma.priceAlert.findUnique({ where: { id } });
    if (!exist) throw new NotFoundException('告警不存在');
    const data: Record<string, unknown> = {};
    if (dto.symbol) {
      const symbol = this.quotesService.normalizeSymbol(dto.symbol);
      if (!symbol) throw new NotFoundException(`无法识别代码: ${dto.symbol}`);
      data.symbol = symbol;
    }
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.alertType) data.alert_type = dto.alertType;
    if (dto.threshold !== undefined) data.threshold = dto.threshold;
    if (dto.notifyChannel) data.notify_channel = dto.notifyChannel;
    if (dto.notifyTarget !== undefined) data.notify_target = dto.notifyTarget;
    return this.prisma.priceAlert.update({ where: { id }, data });
  }

  async toggle(id: string, enabled: boolean) {
    const exist = await this.prisma.priceAlert.findUnique({ where: { id } });
    if (!exist) throw new NotFoundException('告警不存在');
    return this.prisma.priceAlert.update({ where: { id }, data: { is_enabled: enabled } });
  }

  async remove(id: string) {
    const exist = await this.prisma.priceAlert.findUnique({ where: { id } });
    if (!exist) throw new NotFoundException('告警不存在');
    await this.prisma.priceAlert.delete({ where: { id } });
    return { success: true };
  }

  /* ══════════════════════ 触发检测 ══════════════════════ */

  /** 判断是否满足阈值 */
  private isTriggered(type: string, price: number, changePct: number, threshold: number): boolean {
    switch (type) {
      case 'price_up': return price >= threshold;
      case 'price_down': return price <= threshold;
      case 'pct_up': return changePct >= threshold;
      case 'pct_down': return changePct <= threshold;
      default: return false;
    }
  }

  /** 触发说明文案 */
  private describe(type: string, price: number, changePct: number, threshold: number): string {
    const t: Record<string, string> = {
      price_up: `价格突破 ${threshold}`,
      price_down: `价格跌破 ${threshold}`,
      pct_up: `涨幅达到 ${threshold}%`,
      pct_down: `跌幅达到 ${threshold}%`,
    };
    return `${t[type] ?? type}(现价 ${price}, 涨跌幅 ${changePct}%)`;
  }

  /**
   * 扫描所有启用的告警并触发(定时任务 + 可手动调用)
   */
  async checkAlerts(): Promise<{ checked: number; triggered: number }> {
    if (this.checking) return { checked: 0, triggered: 0 };
    this.checking = true;
    let triggered = 0;
    try {
      const alerts = await this.prisma.priceAlert.findMany({ where: { is_enabled: true } });
      if (!alerts.length) return { checked: 0, triggered: 0 };

      // 按 symbol 分组,批量拉取实时行情(避免逐只请求)
      const symbolGroups = new Map<string, typeof alerts>();
      for (const a of alerts) {
        const list = symbolGroups.get(a.symbol) ?? [];
        list.push(a);
        symbolGroups.set(a.symbol, list);
      }

      for (const [symbol, group] of symbolGroups) {
        let quotes;
        try {
          quotes = await this.quotesService.fetchTencentQuotes([symbol]);
        } catch (e: any) {
          this.logger.warn(`告警检查拉取失败 ${symbol}: ${e?.message}`);
          continue;
        }
        const q = quotes[0];
        if (!q) continue;

        for (const alert of group) {
          const hit = this.isTriggered(alert.alert_type, q.price, q.changePct, alert.threshold);
          if (!hit) continue;
          // 冷却:30 分钟内已触发过则跳过
          if (alert.triggered_at && Date.now() - alert.triggered_at.getTime() < COOLDOWN_MS) continue;

          const message = `${q.name}(${q.symbol}) ${this.describe(alert.alert_type, q.price, q.changePct, alert.threshold)}`;
          await this.prisma.priceAlert.update({
            where: { id: alert.id },
            data: { triggered_at: new Date(), trigger_count: { increment: 1 } },
          });
          await this.notify(alert.notify_channel ?? 'log', alert.notify_target ?? '', message);
          triggered++;
        }
      }
      return { checked: alerts.length, triggered };
    } finally {
      this.checking = false;
    }
  }

  /** 通知推送:wecom 群机器人 / email(SMTP)/ log */
  private async notify(channel: string, target: string, message: string): Promise<void> {
    if (channel === 'wecom' && target) {
      try {
        await fetch(target, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ msgtype: 'text', text: { content: `【行情告警】${message}` } }),
        });
        this.logger.log(`[告警推送] 企业微信: ${message}`);
      } catch (e: any) {
        this.logger.error(`[告警推送] 企业微信失败: ${e?.message}`);
      }
      return;
    }
    if (channel === 'email') {
      await this.sendEmailAlert(target, message);
      return;
    }
    this.logger.log(`[告警触发] ${message}`);
  }

  /** 邮件推送(读取 system_configs.extra.smtp 配置) */
  private async sendEmailAlert(to: string, message: string): Promise<void> {
    try {
      const cfg = await this.getNotifyConfig();
      const smtp = cfg.smtp;
      if (!smtp?.host || !smtp?.user || !smtp?.pass) {
        this.logger.warn('[告警推送] 邮件未配置 SMTP,已跳过(请在通知设置中配置)');
        return;
      }
      const { sendMail } = await import('../../utils/smtp.js');
      const recipients = String(to || smtp.to || '')
        .split(',')
        .map((s: string) => s.trim())
        .filter(Boolean);
      for (const rcpt of recipients) {
        try {
          await sendMail({
            host: smtp.host,
            port: Number(smtp.port ?? 465),
            secure: smtp.secure !== false,
            user: smtp.user,
            pass: smtp.pass,
            from: smtp.from || smtp.user,
            to: rcpt,
            subject: `【行情告警】${message.slice(0, 40)}`,
            html: `<p style="font-family:sans-serif">${message}</p><p style="color:#999;font-size:12px">智览 AI 行情告警 · 自动发送</p>`,
          });
          this.logger.log(`[告警推送] 邮件已发送至 ${rcpt}`);
        } catch (e: any) {
          this.logger.error(`[告警推送] 邮件发送失败(${rcpt}): ${e?.message}`);
        }
      }
    } catch (e: any) {
      this.logger.error(`[告警推送] 邮件渠道异常: ${e?.message}`);
    }
  }

  /* ══════════════════════ 通知设置(存 system_configs.extra) ══════════════════════ */

  /** 读取通知配置(企微 webhook / SMTP) */
  async getNotifyConfig(): Promise<any> {
    const row = await this.prisma.systemConfig.findUnique({ where: { id: 'default' } });
    const extra = (row?.extra as any) ?? {};
    return {
      wecom_webhook: extra.wecom_webhook ?? '',
      smtp: extra.smtp ?? {},
    };
  }

  /** 保存通知配置 */
  async saveNotifyConfig(dto: { wecom_webhook?: string; smtp?: Record<string, unknown> }): Promise<any> {
    const row = await this.prisma.systemConfig.findUnique({ where: { id: 'default' } });
    const prev = (row?.extra as any) ?? {};
    const extra = {
      ...prev,
      wecom_webhook: dto.wecom_webhook ?? prev.wecom_webhook ?? '',
      smtp: { ...(prev.smtp ?? {}), ...(dto.smtp ?? {}) },
    };
    await this.prisma.systemConfig.upsert({
      where: { id: 'default' },
      create: { id: 'default', extra: extra as object },
      update: { extra: extra as object },
    });
    return this.getNotifyConfig();
  }

  /** 定时扫描(由动态 interval 驱动,间隔可配置) */
  async cronCheck() {
    try {
      const r = await this.checkAlerts();
      if (r.triggered) this.logger.log(`[定时] 告警扫描: 检查 ${r.checked}, 触发 ${r.triggered}`);
    } catch (e: any) {
      this.logger.error(`[定时] 告警扫描失败: ${e?.message}`);
    }
  }
}
