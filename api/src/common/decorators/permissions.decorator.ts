/**
 * ============================================
 * Permissions 装饰器
 * ============================================
 * 用于标记接口需要的权限编码，配合 PermissionsGuard 进行 RBAC 校验
 */

import { SetMetadata } from '@nestjs/common';

// 元数据键，PermissionsGuard 通过此键读取权限列表
export const PERMISSIONS_KEY = 'permissions';

/**
 * 声明接口所需权限
 * @param permissions - 权限编码列表，如 ['report.read', 'report.create']
 */
export const Permissions = (...permissions: string[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);
