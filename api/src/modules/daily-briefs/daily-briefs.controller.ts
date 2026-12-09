/**
 * 每日简报控制器
 * 提供按日期查询、最近列表、手动生成接口
 */

import { Controller, Get, Post, Query, Param, Delete, Body, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';

import { DailyBriefsService } from './daily-briefs.service.js';
import { AuthGuard } from '../../common/guards/auth.guard.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';

@ApiTags('每日简报')
@Controller('daily-briefs')
@UseGuards(AuthGuard, PermissionsGuard)
@ApiBearerAuth()
export class DailyBriefsController {
  constructor(private readonly dailyBriefsService: DailyBriefsService) {}

  /**
   * 按日期查询简报
   */
  @Get('date')
  @Permissions('daily_brief.read')
  @ApiOperation({ summary: '按日期查询简报' })
  findByDate(@Query('date') date: string) {
    return this.dailyBriefsService.findByDate(date);
  }

  /**
   * 最近简报列表
   */
  @Get('recent')
  @Permissions('daily_brief.read')
  @ApiOperation({ summary: '最近简报列表' })
  findRecent(@Query('limit') limit?: string) {
    return this.dailyBriefsService.findRecent(limit ? Number(limit) : 7);
  }

  /**
   * 手动生成某日简报
   */
  @Post('generate')
  @Permissions('daily_brief.read')
  @ApiOperation({ summary: '生成简报' })
  generate(
    @Body() dto: { date: string },
    @CurrentUser('id') userId: string,
  ) {
    return this.dailyBriefsService.generate(dto.date, userId);
  }

  /**
   * 删除简报
   */
  @Delete(':id')
  @Permissions('daily_brief.read')
  @ApiOperation({ summary: '删除简报' })
  remove(@Param('id') id: string) {
    return this.dailyBriefsService.remove(id);
  }
}
