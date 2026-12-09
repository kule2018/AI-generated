/**
 * 价格告警控制器
 * PriceAlert CRUD + 手动触发检查
 */

import { Controller, Get, Post, Put, Patch, Delete, Body, Param, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AlertsService, CreateAlertDto } from './alerts.service.js';
import { AuthGuard } from '../../common/guards/auth.guard.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { Permissions } from '../../common/decorators/permissions.decorator.js';

@ApiTags('价格告警')
@Controller('alerts')
@UseGuards(AuthGuard, PermissionsGuard)
@ApiBearerAuth()
export class AlertsController {
  constructor(private readonly alertsService: AlertsService) {}

  @Get()
  @Permissions('alert:read')
  @ApiOperation({ summary: '告警列表' })
  findAll() {
    return this.alertsService.findAll();
  }

  @Post()
  @Permissions('alert:write')
  @ApiOperation({ summary: '创建告警' })
  create(@Body() dto: CreateAlertDto) {
    return this.alertsService.create(dto);
  }

  @Put(':id')
  @Permissions('alert:write')
  @ApiOperation({ summary: '更新告警' })
  update(@Param('id') id: string, @Body() dto: Partial<CreateAlertDto>) {
    return this.alertsService.update(id, dto);
  }

  @Patch(':id/toggle')
  @Permissions('alert:write')
  @ApiOperation({ summary: '启用/停用告警' })
  toggle(@Param('id') id: string, @Body() dto: { enabled: boolean }) {
    return this.alertsService.toggle(id, dto.enabled);
  }

  @Delete(':id')
  @Permissions('alert:write')
  @ApiOperation({ summary: '删除告警' })
  remove(@Param('id') id: string) {
    return this.alertsService.remove(id);
  }

  @Post('check')
  @Permissions('alert:write')
  @ApiOperation({ summary: '手动触发一次告警扫描' })
  check() {
    return this.alertsService.checkAlerts();
  }

  /** 通知设置:读取 */
  @Get('notify-config')
  @Permissions('alert:read')
  @ApiOperation({ summary: '通知设置(企微/邮件)' })
  getNotifyConfig() {
    return this.alertsService.getNotifyConfig();
  }

  /** 通知设置:保存 */
  @Post('notify-config')
  @Permissions('alert:write')
  @ApiOperation({ summary: '保存通知设置' })
  saveNotifyConfig(@Body() dto: { wecom_webhook?: string; smtp?: Record<string, unknown> }) {
    return this.alertsService.saveNotifyConfig(dto);
  }
}
