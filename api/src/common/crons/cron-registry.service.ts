/**
 * 定时任务注册表(全局)
 * 各模块把自身的 reload 回调注册进来;配置变更后统一 reloadAll,避免模块间循环依赖
 */

import { Global, Injectable, Logger, Module } from '@nestjs/common';

@Injectable()
export class CronRegistryService {
  private readonly logger = new Logger(CronRegistryService.name);
  private reloaders: (() => Promise<void>)[] = [];

  /** 注册定时任务重载回调(模块 onModuleInit 时调用) */
  register(reloader: () => Promise<void>) {
    this.reloaders.push(reloader);
  }

  /** 统一重载所有注册的定时任务 */
  async reloadAll(): Promise<void> {
    for (const r of this.reloaders) {
      try {
        await r();
      } catch (e: any) {
        this.logger.warn(`定时任务重载失败: ${e?.message}`);
      }
    }
  }
}

@Global()
@Module({
  providers: [CronRegistryService],
  exports: [CronRegistryService],
})
export class CronRegistryModule {}
