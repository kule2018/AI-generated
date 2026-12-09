/**
 * ============================================
 * 创建用户 DTO
 * ============================================
 */

import {
  IsString,
  IsOptional,
  IsEmail,
  IsEnum,
  MinLength,
  MaxLength,
} from 'class-validator';
import { UserStatus } from '@prisma/client';

export class CreateUserDto {
  /**
   * 用户名
   */
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  username!: string;

  /**
   * 初始密码
   */
  @IsString()
  @MinLength(6)
  @MaxLength(100)
  password!: string;

  /**
   * 昵称
   */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  nickname?: string;

  /**
   * 邮箱
   */
  @IsOptional()
  @IsEmail()
  email?: string;

  /**
   * 账号状态
   */
  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus = 'active';

  /**
   * 所属部门 ID
   */
  @IsOptional()
  @IsString()
  departmentId?: string;

  /**
   * 角色 ID 列表
   */
  @IsOptional()
  roleIds?: string[];
}
