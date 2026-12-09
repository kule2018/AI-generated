/**
 * 研报控制器
 * 提供研报列表、详情、创建、删除接口
 */

import { Controller, Get, Post, Body, Param, Delete, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';

import { ReportsService } from './reports.service.js';
import { QueryReportDto } from './dto/query-report.dto.js';
import { AuthGuard } from '../../common/guards/auth.guard.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';

@ApiTags('研报中心')
@Controller('reports')
@UseGuards(AuthGuard, PermissionsGuard)
@ApiBearerAuth()
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  /**
   * 查询研报列表
   */
  @Get()
  @Permissions('report.read')
  @ApiOperation({ summary: '研报列表' })
  findAll(@Query() dto: QueryReportDto) {
    return this.reportsService.findAll(dto);
  }

  /**
   * 查询研报详情
   */
  @Get(':id')
  @Permissions('report.read')
  @ApiOperation({ summary: '研报详情' })
  findOne(@Param('id') id: string) {
    return this.reportsService.findOne(id);
  }

  /**
   * 创建研报（通常来自 AI 生成或人工编辑）
   */
  @Post()
  @Permissions('report.create')
  @ApiOperation({ summary: '创建研报' })
  create(
    @Body()
    dto: {
      title: string;
      subtitle?: string;
      reportType?: string;
      category?: string;
      content?: string;
      aiSummary?: string;
      documentIds?: string[];
    },
    @CurrentUser('id') userId: string,
  ) {
    return this.reportsService.create({ ...dto, createdBy: userId });
  }

  /**
   * 删除研报
   */
  @Delete(':id')
  @Permissions('report.delete')
  @ApiOperation({ summary: '删除研报' })
  remove(@Param('id') id: string) {
    return this.reportsService.remove(id);
  }

  /**
   * LLM 生成研报正文(聚合引用文档)
   */
  @Post(':id/generate')
  @Permissions('report.write')
  @ApiOperation({ summary: 'LLM 生成研报正文' })
  generate(@Param('id') id: string) {
    return this.reportsService.generateWithLLM(id);
  }
}
