/**
 * Agents 控制器
 * - /agents/status：运行时聚合状态（监控页，登录即可）
 * - /agents/defs：多 Agent 定义 CRUD、启停、模型绑定、本地采集触发
 */

import { Controller, Get, Post, Body, Param, Put, Delete, HttpCode } from '@nestjs/common';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { AgentsService } from './agents.service.js';
import { CreateAgentDto, UpdateAgentDto, CollectTriggerDto } from './dto/agent.dto.js';

@Controller('agents')
export class AgentsController {
  constructor(private readonly agentsService: AgentsService) {}

  /** 运行时 Agent 状态聚合（监控页使用，仅需登录） */
  @Get('status')
  status() {
    return this.agentsService.getStatus();
  }

  /** 多 Agent 定义列表 */
  @Get('defs')
  @Permissions('agents:read')
  listDefs() {
    return this.agentsService.listDefs();
  }

  @Get('defs/:id')
  @Permissions('agents:read')
  getDef(@Param('id') id: string) {
    return this.agentsService.getDef(id);
  }

  @Post('defs')
  @Permissions('agents:write')
  createDef(@Body() dto: CreateAgentDto) {
    return this.agentsService.createDef(dto);
  }

  @Put('defs/:id')
  @Permissions('agents:write')
  updateDef(@Param('id') id: string, @Body() dto: UpdateAgentDto) {
    return this.agentsService.updateDef(id, dto);
  }

  @Delete('defs/:id')
  @Permissions('agents:write')
  @HttpCode(200)
  deleteDef(@Param('id') id: string) {
    return this.agentsService.deleteDef(id);
  }

  /** 本地触发一次采集（演示） */
  @Post('collect')
  @Permissions('agents:write')
  triggerCollect(@Body() dto: CollectTriggerDto) {
    return this.agentsService.triggerCollect(dto);
  }
}
