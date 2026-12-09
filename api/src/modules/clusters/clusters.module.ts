/**
 * 聚类分析模块
 */

import { Module } from '@nestjs/common';
import { ClustersService } from './clusters.service.js';
import { ClustersController } from './clusters.controller.js';

@Module({
  controllers: [ClustersController],
  providers: [ClustersService],
  exports: [ClustersService],
})
export class ClustersModule {}
