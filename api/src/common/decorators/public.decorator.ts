/**
 * 公开接口装饰器
 * 标记的方法跳过 AuthGuard 认证(用于健康检查、公开查询等)
 * 用法:@Public() 加在方法或控制器上
 */

import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
