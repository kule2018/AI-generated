/**
 * ============================================
 * 用户列表查询 DTO
 * ============================================
 */

import { IsOptional, IsString, IsEnum } from 'class-validator';
import { UserStatus } from '@prisma/client';
import { PaginationDto } from '../../../common/dto/pagination.dto.js';

export class QueryUserDto extends PaginationDto {
  /**
   * 按用户名或昵称模糊搜索
   */
  @IsOptional()
  @IsString()
  keyword?: string;

  /**
   * 按账号状态筛选
   */
  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;

  /**
   * 按部门筛选
   */
  @IsOptional()
  @IsString()
  departmentId?: string;
}
