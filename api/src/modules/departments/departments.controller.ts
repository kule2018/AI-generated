/**
 * 部门管理控制器
 */

import { Controller, Get, Post, Body, Patch, Param, Delete, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';

import { DepartmentsService } from './departments.service.js';
import { AuthGuard } from '../../common/guards/auth.guard.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';

@ApiTags('部门管理')
@Controller('departments')
@UseGuards(AuthGuard, PermissionsGuard)
@ApiBearerAuth()
export class DepartmentsController {
  constructor(private readonly departmentsService: DepartmentsService) {}

  /**
   * 创建部门
   */
  @Post()
  @ApiOperation({ summary: '创建部门' })
  create(@Body() dto: { name: string; parentId?: string }) {
    return this.departmentsService.create(dto);
  }

  /**
   * 获取部门树
   */
  @Get()
  @ApiOperation({ summary: '部门树' })
  findTree() {
    return this.departmentsService.findTree();
  }

  /**
   * 更新部门
   */
  @Patch(':id')
  @ApiOperation({ summary: '更新部门' })
  update(@Param('id') id: string, @Body() dto: { name?: string; parentId?: string }) {
    return this.departmentsService.update(id, dto);
  }

  /**
   * 删除部门
   */
  @Delete(':id')
  @ApiOperation({ summary: '删除部门' })
  remove(@Param('id') id: string) {
    return this.departmentsService.remove(id);
  }
}
