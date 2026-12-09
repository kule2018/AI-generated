/**
 * ============================================
 * 登录请求 DTO
 * ============================================
 */

import { IsString, MinLength, MaxLength } from 'class-validator';

export class LoginDto {
  /**
   * 登录用户名
   */
  @IsString({ message: '用户名必须是字符串' })
  @MinLength(2, { message: '用户名长度至少 2 位' })
  @MaxLength(100, { message: '用户名长度最多 100 位' })
  username!: string;

  /**
   * 登录密码
   */
  @IsString({ message: '密码必须是字符串' })
  @MinLength(6, { message: '密码长度至少 6 位' })
  @MaxLength(100, { message: '密码长度最多 100 位' })
  password!: string;
}
