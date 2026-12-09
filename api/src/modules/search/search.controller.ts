/**
 * 智能搜索控制器
 * 提供混合搜索（关键词 + 语义向量）接口
 */

import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';

import { SearchService } from './search.service.js';
import { AuthGuard } from '../../common/guards/auth.guard.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { Permissions } from '../../common/decorators/permissions.decorator.js';

@ApiTags('智能搜索')
@Controller('search')
@UseGuards(AuthGuard, PermissionsGuard)
@ApiBearerAuth()
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  /**
   * 混合搜索
   */
  @Get()
  @Permissions('document.read')
  @ApiOperation({ summary: '混合搜索' })
  search(
    @Query('q') query: string,
    @Query('limit') limit?: string,
    @Query('docType') docType?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    return this.searchService.search(query, limit ? Number(limit) : 20, {
      docType,
      startDate,
      endDate,
    });
  }
}
