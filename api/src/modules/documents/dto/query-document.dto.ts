/**
 * 文档素材查询 DTO
 */

import { IsOptional, IsString, IsDateString } from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto.js';

export class QueryDocumentDto extends PaginationDto {
  /**
   * 关键词：标题/内容模糊搜索
   */
  @IsOptional()
  @IsString()
  keyword?: string;

  /**
   * 文档类型
   */
  @IsOptional()
  @IsString()
  docType?: string;

  /**
   * 来源站点
   */
  @IsOptional()
  @IsString()
  sourceName?: string;

  /**
   * 开始日期
   */
  @IsOptional()
  @IsDateString()
  startDate?: string;

  /**
   * 结束日期
   */
  @IsOptional()
  @IsDateString()
  endDate?: string;

  /**
   * 标签筛选
   */
  @IsOptional()
  @IsString({ each: true })
  tags?: string[];
}
