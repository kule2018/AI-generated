import { IsBoolean, IsInt, IsOptional, IsString, IsObject, Min, Max } from 'class-validator';
import { Transform } from 'class-transformer';

/** 布尔字段解析：'true' / '1' / true => true */
function toBool(val: any): any {
  if (val === 'true' || val === 1 || val === '1' || val === true) return true;
  if (val === 'false' || val === 0 || val === '0' || val === false) return false;
  return val;
}

export class CreateAgentDto {
  @IsString() key!: string;
  @IsString() name!: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() type?: string;
  @IsOptional() @IsString() icon?: string;
  @IsOptional() @IsString() model_id?: string | null;
  @IsOptional() @IsBoolean() @Transform(toBool) is_enabled?: boolean;
  @IsOptional() @IsBoolean() @Transform(toBool) is_system?: boolean;
  @IsOptional() @IsInt() sort_order?: number;
  @IsOptional() @IsObject() config?: Record<string, any>;
}

export class UpdateAgentDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() type?: string;
  @IsOptional() @IsString() icon?: string;
  @IsOptional() @IsString() model_id?: string | null;
  @IsOptional() @IsBoolean() @Transform(toBool) is_enabled?: boolean;
  @IsOptional() @IsInt() sort_order?: number;
  @IsOptional() @IsObject() config?: Record<string, any>;
}

/** 本地采集触发参数 */
export class CollectTriggerDto {
  @IsOptional() @IsInt() @Min(1) @Max(500) limit?: number = 20;
  @IsOptional() @IsString() topic?: string;
}
