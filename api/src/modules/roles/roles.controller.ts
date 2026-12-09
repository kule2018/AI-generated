/**
 * 角色权限控制器
 */

import { Controller, Get, Post, Body, Patch, Param, Delete, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';

import { RolesService } from './roles.service.js';
import { AuthGuard } from '../../common/guards/auth.guard.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { Permissions } from '../../common/decorators/permissions.decorator.js';

@ApiTags('角色权限')
@Controller('roles')
@UseGuards(AuthGuard, PermissionsGuard)
@ApiBearerAuth()
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  /**
   * 创建角色
   */
  @Post()
  @Permissions('role.manage')
  @ApiOperation({ summary: '创建角色' })
  create(@Body() dto: { code: string; name: string; description?: string; permissionIds?: string[] }) {
    return this.rolesService.create(dto);
  }

  /**
   * 角色列表
   */
  @Get()
  @Permissions('role.manage')
  @ApiOperation({ summary: '角色列表' })
  findAll() {
    return this.rolesService.findAll();
  }

  /**
   * 权限列表
   */
  @Get('permissions')
  @Permissions('role.manage')
  @ApiOperation({ summary: '权限列表' })
  findPermissions() {
    return this.rolesService.findPermissions();
  }

  /**
   * 更新角色
   */
  @Patch(':id')
  @Permissions('role.manage')
  @ApiOperation({ summary: '更新角色' })
  update(
    @Param('id') id: string,
    @Body() dto: { name?: string; description?: string; permissionIds?: string[] },
  ) {
    return this.rolesService.update(id, dto);
  }

  /**
   * 删除角色
   */
  @Delete(':id')
  @Permissions('role.manage')
  @ApiOperation({ summary: '删除角色' })
  remove(@Param('id') id: string) {
    return this.rolesService.remove(id);
  }
}
