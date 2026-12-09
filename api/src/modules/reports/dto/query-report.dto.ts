/**
 * 研报查询 DTO
 */

import { IsOptional, IsString, IsInt, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';
import { PaginationDto } from '../../../common/dto/pagination.dto.js';

export class QueryReportDto extends PaginationDto {
  /**
   * 关键词：标题/摘要搜索
   */
  @IsOptional()
  @IsString()
  keyword?: string;

  /**
   * 研报类型
   */
  @IsOptional()
  @IsString()
  reportType?: string;

  /**
   * 研报状态
   */
  @IsOptional()
  @IsString()
  status?: string;

  /**
   * 分类
   */
  @IsOptional()
  @IsString()
  category?: string;

  /**
   * 最低重要性
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  minImportance?: number;
}
