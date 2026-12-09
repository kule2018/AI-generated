/**
 * 对象存储模块（RustFS）
 *
 * 导出 StorageService，供文档、研报导出、简报导出等模块复用。
 */

import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { StorageService } from './storage.service.js';
import { StorageController } from './storage.controller.js';

@Module({
  imports: [ConfigModule],
  controllers: [StorageController],
  providers: [StorageService],
  exports: [StorageService],
})
export class StorageModule {}
