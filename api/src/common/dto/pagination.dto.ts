/**
 * ============================================
 * 通用分页查询基类
 * ============================================
 * 所有列表查询 DTO 可继承此类，统一分页参数
 */

import { IsOptional, IsInt, Min, Max, IsString } from 'class-validator';
import { Type } from 'class-transformer';

export class PaginationDto {
  /**
   * 当前页码，从 1 开始
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'page 必须是整数' })
  @Min(1, { message: 'page 最小为 1' })
  page: number = 1;

  /**
   * 每页条数
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit 必须是整数' })
  @Min(1, { message: 'limit 最小为 1' })
  @Max(200, { message: 'limit 最大为 200' })
  limit: number = 20;

  /**
   * 排序字段，支持逗号分隔多字段
   */
  @IsOptional()
  @IsString()
  sortBy?: string;

  /**
   * 排序方向：asc / desc
   */
  @IsOptional()
  @IsString()
  order?: 'asc' | 'desc' = 'desc';
}
