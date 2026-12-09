/**
 * 系统控制器
 * 提供配置、监控主题、爬虫站点、日志、统计接口
 */

import { Controller, Get, Post, Patch, Delete, Body, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';

import { SystemService } from './system.service.js';
import { AuthGuard } from '../../common/guards/auth.guard.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';

@ApiTags('系统配置')
@Controller('system')
@UseGuards(AuthGuard, PermissionsGuard)
@ApiBearerAuth()
export class SystemController {
  constructor(private readonly systemService: SystemService) {}

  /**
   * 系统配置
   */
  @Get('config')
  @Permissions('system.config')
  @ApiOperation({ summary: '系统配置' })
  getConfig() {
    return this.systemService.getConfig();
  }

  /**
   * 更新系统配置
   */
  @Patch('config')
  @Permissions('system.config')
  @ApiOperation({ summary: '更新系统配置' })
  updateConfig(@Body() dto: Record<string, unknown>) {
    return this.systemService.updateConfig(dto);
  }

  /**
   * 监控主题列表
   */
  @Get('monitor-topics')
  @Permissions('monitor.read')
  @ApiOperation({ summary: '监控主题列表' })
  findMonitorTopics() {
    return this.systemService.findMonitorTopics();
  }

  /**
   * 创建监控主题
   */
  @Post('monitor-topics')
  @Permissions('system.config')
  @ApiOperation({ summary: '创建监控主题' })
  createMonitorTopic(@Body() dto: { name: string; keywords: string; isEnabled?: boolean; sortOrder?: number }) {
    return this.systemService.createMonitorTopic(dto);
  }

  /**
   * 更新监控主题
   */
  @Patch('monitor-topics/:id')
  @Permissions('system.config')
  @ApiOperation({ summary: '更新监控主题' })
  updateMonitorTopic(@Param('id') id: string, @Body() dto: Partial<{ name: string; keywords: string; isEnabled: boolean; sortOrder: number }>) {
    return this.systemService.updateMonitorTopic(id, dto);
  }

  /**
   * 删除监控主题
   */
  @Delete('monitor-topics/:id')
  @Permissions('system.config')
  @ApiOperation({ summary: '删除监控主题' })
  removeMonitorTopic(@Param('id') id: string) {
    return this.systemService.removeMonitorTopic(id);
  }

  /**
   * 爬虫站点列表
   */
  @Get('crawler-sites')
  @Permissions('system.config')
  @ApiOperation({ summary: '爬虫站点列表' })
  findCrawlerSites() {
    return this.systemService.findCrawlerSites();
  }

  /**
   * 创建爬虫站点
   */
  @Post('crawler-sites')
  @Permissions('system.config')
  @ApiOperation({ summary: '创建爬虫站点' })
  createCrawlerSite(@Body() dto: { name: string; url: string; category?: string; selector?: string; linkAttr?: string; isEnabled?: boolean; sortOrder?: number }) {
    return this.systemService.createCrawlerSite(dto);
  }

  /**
   * 更新爬虫站点
   */
  @Patch('crawler-sites/:id')
  @Permissions('system.config')
  @ApiOperation({ summary: '更新爬虫站点' })
  updateCrawlerSite(@Param('id') id: string, @Body() dto: Partial<{ name: string; url: string; category: string; selector: string; linkAttr: string; isEnabled: boolean; sortOrder: number }>) {
    return this.systemService.updateCrawlerSite(id, dto);
  }

  /**
   * 删除爬虫站点
   */
  @Delete('crawler-sites/:id')
  @Permissions('system.config')
  @ApiOperation({ summary: '删除爬虫站点' })
  removeCrawlerSite(@Param('id') id: string) {
    return this.systemService.removeCrawlerSite(id);
  }

  /**
   * 操作日志
   */
  @Get('logs')
  @Permissions('system.log')
  @ApiOperation({ summary: '操作日志' })
  findLogs(@Query('page') page?: string, @Query('limit') limit?: string, @Query('module') module?: string) {
    return this.systemService.findLogs(page ? Number(page) : 1, limit ? Number(limit) : 20, module);
  }

  /**
   * 系统健康探测(公开,供顶栏/容器健康检查使用)
   */
  @Get('health')
  @Public()
  @ApiOperation({ summary: '系统健康探测(公开)' })
  getHealth() {
    return this.systemService.getHealth();
  }

  /**
   * 系统统计概览
   */
  @Get('stats')
  @Permissions('system.config')
  @ApiOperation({ summary: '系统概览' })
  getStats() {
    return this.systemService.getStats();
  }

  /**
   * 今日运行指标
   */
  @Get('stats/today')
  @Permissions('system.config')
  @ApiOperation({ summary: '今日指标' })
  getTodayStats() {
    return this.systemService.getTodayStats();
  }

  /**
   * 近 N 日趋势
   */
  @Get('stats/trend')
  @Permissions('system.config')
  @ApiOperation({ summary: '运行趋势' })
  getTrend(@Query('days') days?: string) {
    return this.systemService.getTrend(days ? Number(days) : 7);
  }
}
