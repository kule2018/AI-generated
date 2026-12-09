/**
 * 系统模块
 * 提供系统配置、监控主题、爬虫站点、操作日志的读写
 */

import { Module } from '@nestjs/common';
import { SystemService } from './system.service.js';
import { SystemController } from './system.controller.js';

@Module({
  controllers: [SystemController],
  providers: [SystemService],
  exports: [SystemService],
})
export class SystemModule {}
