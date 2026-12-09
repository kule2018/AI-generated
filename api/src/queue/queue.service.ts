/**
 * BullMQ 任务队列服务(兑现官方 TODO #3:重计算任务迁入队列)
 *
 * 设计:
 * - 启动时探测 Redis(REDIS_URL):可用 → 使用 BullMQ 队列异步执行;不可用 → 自动降级同步执行
 * - 任务处理器由调用方 register() 注册,避免服务间循环依赖
 * - 不阻塞应用启动:Redis 连接失败仅降级并告警
 */

import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';

type TaskHandler = (payload: any) => Promise<any>;

@Injectable()
export class QueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(QueueService.name);
  private redisUrl = '';
  private connection: IORedis | null = null;
  private queue: Queue | null = null;
  private worker: Worker | null = null;
  private handlers = new Map<string, TaskHandler>();
  private available = false;

  constructor(config: ConfigService) {
    this.redisUrl = config.get<string>('redis.url') ?? '';
  }

  /** 启动时探测 Redis,决定走队列还是同步 */
  async onModuleInit() {
    if (!this.redisUrl) {
      this.logger.warn('未配置 REDIS_URL,任务以同步方式执行');
      return;
    }
    try {
      this.connection = new IORedis(this.redisUrl, {
        maxRetriesPerRequest: 1,
        lazyConnect: true,
        connectTimeout: 3000,
        retryStrategy: () => null, // 不自动重连,失败即降级
      });
      await this.connection.connect();
      await this.connection.ping();
      this.available = true;

      this.queue = new Queue('zhilan-tasks', { connection: this.connection });
      this.worker = new Worker(
        'zhilan-tasks',
        async (job) => {
          const handler = this.handlers.get(job.name);
          if (!handler) return { skipped: true };
          return handler(job.data);
        },
        { connection: this.connection, concurrency: 2 },
      );
      this.logger.log('BullMQ 队列已连接 Redis,任务将异步执行');
    } catch (e: any) {
      this.available = false;
      this.logger.warn(`Redis 不可用,任务将同步执行: ${e?.message}`);
    }
  }

  /** 注册任务处理器(模块初始化时调用) */
  register(name: string, handler: TaskHandler) {
    this.handlers.set(name, handler);
  }

  /** 任务是否走队列(供调用方判断) */
  isAsync(): boolean {
    return this.available;
  }

  /**
   * 入队执行:Redis 可用 → 投递到 BullMQ 异步执行;不可用 → 立即同步执行并返回结果
   */
  async enqueue(
    name: string,
    payload: any,
  ): Promise<{ mode: 'async' | 'sync'; jobId?: string; result?: any }> {
    if (this.available && this.queue) {
      const job = await this.queue.add(name, payload);
      return { mode: 'async', jobId: job.id };
    }
    const handler = this.handlers.get(name);
    if (handler) {
      const result = await handler(payload);
      return { mode: 'sync', result };
    }
    return { mode: 'sync' };
  }

  /** 队列待处理数量(仅队列模式) */
  async pendingCount(): Promise<number> {
    if (!this.available || !this.queue) return 0;
    const counts = await this.queue.getJobCounts('waiting', 'active', 'delayed');
    return counts.waiting + counts.active + counts.delayed;
  }

  async onModuleDestroy() {
    await this.worker?.close();
    await this.queue?.close();
    await this.connection?.quit().catch(() => undefined);
  }
}
