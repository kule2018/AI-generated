/**
 * ============================================
 * 用户管理控制器
 * ============================================
 */

import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';

import { UsersService } from './users.service.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { QueryUserDto } from './dto/query-user.dto.js';
import { AuthGuard } from '../../common/guards/auth.guard.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { Permissions } from '../../common/decorators/permissions.decorator.js';

@ApiTags('用户管理')
@Controller('users')
@UseGuards(AuthGuard, PermissionsGuard)
@ApiBearerAuth()
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  /**
   * 创建用户
   */
  @Post()
  @Permissions('user.create')
  @ApiOperation({ summary: '创建用户' })
  create(@Body() dto: CreateUserDto) {
    return this.usersService.create(dto);
  }

  /**
   * 查询用户列表
   */
  @Get()
  @Permissions('user.read')
  @ApiOperation({ summary: '用户列表' })
  findAll(@Query() dto: QueryUserDto) {
    return this.usersService.findAll(dto);
  }

  /**
   * 查询用户详情
   */
  @Get(':id')
  @Permissions('user.read')
  @ApiOperation({ summary: '用户详情' })
  findOne(@Param('id') id: string) {
    return this.usersService.findOne(id);
  }

  /**
   * 更新用户
   */
  @Patch(':id')
  @Permissions('user.update')
  @ApiOperation({ summary: '更新用户' })
  update(@Param('id') id: string, @Body() dto: UpdateUserDto) {
    return this.usersService.update(id, dto);
  }

  /**
   * 删除用户
   */
  @Delete(':id')
  @Permissions('user.delete')
  @ApiOperation({ summary: '删除用户' })
  remove(@Param('id') id: string) {
    return this.usersService.remove(id);
  }
}
