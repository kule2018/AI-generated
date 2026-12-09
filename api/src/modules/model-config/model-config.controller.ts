/**
 * AI 模型配置管理控制器
 */

import { Controller, Get, Post, Body, Param, Put, Delete, Query, HttpCode } from '@nestjs/common';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { ModelConfigService } from './model-config.service.js';
import { CreateModelConfigDto, UpdateModelConfigDto, TestModelConfigDto } from './dto/model-config.dto.js';

@Controller('model-config')
export class ModelConfigController {
  constructor(private readonly service: ModelConfigService) {}

  @Get('list')
  @Permissions('model:read')
  list(@Query('type') type?: string, @Query('enabledOnly') enabledOnly?: string) {
    return this.service.list(type, enabledOnly === 'true');
  }

  @Get(':id')
  @Permissions('model:read')
  getById(@Param('id') id: string) {
    return this.service.getById(id);
  }

  @Post()
  @Permissions('model:write')
  create(@Body() dto: CreateModelConfigDto) {
    return this.service.create(dto);
  }

  @Put(':id')
  @Permissions('model:write')
  update(@Param('id') id: string, @Body() dto: UpdateModelConfigDto) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @Permissions('model:write')
  @HttpCode(200)
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }

  @Post(':id/default')
  @Permissions('model:write')
  setDefault(@Param('id') id: string) {
    return this.service.setDefault(id);
  }

  @Post('test')
  @Permissions('model:write')
  test(@Body() dto: TestModelConfigDto) {
    return this.service.test(dto);
  }
}
