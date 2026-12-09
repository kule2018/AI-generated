/**
 * ============================================
 * RBAC 权限守卫
 * ============================================
 * 在 AuthGuard 之后执行，校验当前用户是否拥有接口声明的权限
 */

import { CanActivate, ExecutionContext, Injectable, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';

import { PERMISSIONS_KEY } from '../decorators/permissions.decorator.js';
import { CurrentUserPayload } from '../decorators/current-user.decorator.js';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  /**
   * 判断用户是否具备所需权限
   * @param context - 执行上下文
   * @returns true 表示通过，否则抛出 ForbiddenException
   */
  async canActivate(context: ExecutionContext): Promise<boolean> {
    // 从方法/类反射元数据中读取权限列表
    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    // 未声明权限则放行
    if (!requiredPermissions || requiredPermissions.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const user = request.user as CurrentUserPayload | undefined;

    if (!user) {
      throw new ForbiddenException('未获取到用户信息');
    }

    // 判断用户角色是否包含任意一个所需权限
    const hasPermission = requiredPermissions.some((permission) =>
      user.roles.includes(permission),
    );

    if (!hasPermission) {
      throw new ForbiddenException(`需要权限: ${requiredPermissions.join(', ')}`);
    }

    return true;
  }
}
