/**
 * 聚类分析控制器
 * 提供主题列表、详情、执行聚类与删除接口
 */

import { Controller, Get, Post, Param, Delete, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';

import { ClustersService } from './clusters.service.js';
import { AuthGuard } from '../../common/guards/auth.guard.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { Permissions } from '../../common/decorators/permissions.decorator.js';

@ApiTags('聚类分析')
@Controller('clusters')
@UseGuards(AuthGuard, PermissionsGuard)
@ApiBearerAuth()
export class ClustersController {
  constructor(private readonly clustersService: ClustersService) {}

  /**
   * 查询聚类主题列表
   */
  @Get()
  @Permissions('cluster.read')
  @ApiOperation({ summary: '聚类主题列表' })
  findAll(@Query('runId') runId?: string) {
    return this.clustersService.findAll(runId);
  }

  /**
   * 查询聚类主题详情
   */
  @Get(':id')
  @Permissions('cluster.read')
  @ApiOperation({ summary: '聚类主题详情' })
  findOne(@Param('id') id: string) {
    return this.clustersService.findOne(id);
  }

  /**
   * 执行聚类分析
   */
  @Post('run')
  @Permissions('cluster.run')
  @ApiOperation({ summary: '执行聚类' })
  run(
    @Body()
    dto: {
      startDate?: string;
      endDate?: string;
      similarityThreshold?: number;
      maxClusters?: number;
    },
  ) {
    return this.clustersService.run(dto);
  }

  /**
   * 删除聚类主题
   */
  @Delete(':id')
  @Permissions('cluster.read')
  @ApiOperation({ summary: '删除聚类主题' })
  remove(@Param('id') id: string) {
    return this.clustersService.remove(id);
  }
}
