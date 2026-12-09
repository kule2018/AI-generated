import { IsBoolean, IsEnum, IsInt, IsNumber, IsOptional, IsString, IsObject, Min, Max, IsIn } from 'class-validator';
import { Transform } from 'class-transformer';

function toBool(val: any): any {
  if (val === 'true' || val === 1 || val === '1' || val === true) return true;
  if (val === 'false' || val === 0 || val === '0' || val === false) return false;
  return val;
}

export class CreateModelConfigDto {
  @IsString() name!: string;
  @IsString() provider!: string;
  @IsString() model!: string;
  @IsOptional() @IsString() api_base?: string;
  @IsOptional() @IsString() api_key?: string;
  @IsOptional() @IsString() api_version?: string;
  @IsOptional() @IsIn(['chat', 'embedding', 'rerank', 'vision']) type?: string = 'chat';
  @IsOptional() @IsNumber() @Min(0) @Max(2) temperature?: number = 0.7;
  @IsOptional() @IsInt() @Min(1) @Max(128000) max_tokens?: number = 2048;
  @IsOptional() @IsNumber() @Min(0) @Max(1) top_p?: number = 1;
  @IsOptional() @IsBoolean() @Transform(toBool) is_default?: boolean;
  @IsOptional() @IsBoolean() @Transform(toBool) is_enabled?: boolean;
  @IsOptional() @IsInt() @Min(0) sort_order?: number = 0;
  @IsOptional() @IsObject() extra?: Record<string, any>;
}

export class UpdateModelConfigDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() provider?: string;
  @IsOptional() @IsString() model?: string;
  @IsOptional() @IsString() api_base?: string;
  @IsOptional() @IsString() api_key?: string;
  @IsOptional() @IsString() api_version?: string;
  @IsOptional() @IsIn(['chat', 'embedding', 'rerank', 'vision']) type?: string;
  @IsOptional() @IsNumber() @Min(0) @Max(2) temperature?: number;
  @IsOptional() @IsInt() @Min(1) @Max(128000) max_tokens?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1) top_p?: number;
  @IsOptional() @IsBoolean() @Transform(toBool) is_default?: boolean;
  @IsOptional() @IsBoolean() @Transform(toBool) is_enabled?: boolean;
  @IsOptional() @IsInt() @Min(0) sort_order?: number;
  @IsOptional() @IsObject() extra?: Record<string, any>;
}

export class TestModelConfigDto {
  @IsOptional() @IsString() provider?: string;
  @IsOptional() @IsString() model?: string;
  @IsOptional() @IsString() api_base?: string;
  @IsOptional() @IsString() api_key?: string;
  @IsOptional() @IsString() api_version?: string;
  @IsOptional() @IsIn(['chat', 'embedding', 'rerank', 'vision']) type?: string = 'chat';
}
