/**
 * ============================================
 * 更新用户 DTO
 * ============================================
 */

import { PartialType } from '@nestjs/swagger';
import { CreateUserDto } from './create-user.dto.js';

export class UpdateUserDto extends PartialType(CreateUserDto) {}
