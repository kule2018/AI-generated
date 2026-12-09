/**
 * 文档素材控制器
 */

import { Controller, Get, Post, Body, Param, Delete, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';

import { DocumentsService } from './documents.service.js';
import { QueryDocumentDto } from './dto/query-document.dto.js';
import { AuthGuard } from '../../common/guards/auth.guard.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';

@ApiTags('文档素材')
@Controller('documents')
@UseGuards(AuthGuard, PermissionsGuard)
@ApiBearerAuth()
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  /**
   * 查询文档列表
   */
  @Get()
  @Permissions('document.read')
  @ApiOperation({ summary: '文档列表' })
  findAll(@Query() dto: QueryDocumentDto) {
    return this.documentsService.findAll(dto);
  }

  /**
   * 查询文档详情
   */
  @Get(':id')
  @Permissions('document.read')
  @ApiOperation({ summary: '文档详情' })
  findOne(@Param('id') id: string) {
    return this.documentsService.findOne(id);
  }

  /**
   * 创建文档素材（采集系统或人工录入）
   */
  @Post()
  @Permissions('document.read')
  @ApiOperation({ summary: '创建文档' })
  create(
    @Body() dto: { title: string; content?: string; docType?: string; sourceName?: string; sourceUrl?: string; tags?: string[] },
    @CurrentUser('id') userId: string,
  ) {
    return this.documentsService.create({ ...dto, createdBy: userId });
  }

  /**
   * 删除文档
   */
  @Delete(':id')
  @Permissions('document.delete')
  @ApiOperation({ summary: '删除文档' })
  remove(@Param('id') id: string) {
    return this.documentsService.remove(id);
  }

  /**
   * 热门标签
   */
  @Get('tags/hot')
  @Permissions('document.read')
  @ApiOperation({ summary: '热门标签' })
  getHotTags() {
    return this.documentsService.getHotTags();
  }
}
