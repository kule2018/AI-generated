/**
 * ============================================
 * JWT 认证守卫
 * ============================================
 * 校验请求头中的 Bearer Token，解析后将用户信息挂载到 request.user
 */

import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';

import { CurrentUserPayload } from '../decorators/current-user.decorator.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class AuthGuard implements CanActivate {
  private readonly logger = new Logger(AuthGuard.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * 判断请求是否通过认证
   *
   * 鉴权流程:
   * 1. 解析 Bearer Token 并验签,得到 payload(sub/username/roles/...)
   * 2. 用 payload.sub 反查数据库,重新计算该用户当前的权限码列表,
   *    覆盖 token 内嵌的 roles —— 这样权限调整(新增/撤销)无需强制重新登录即可生效
   * 3. 若查库失败,降级使用 token 内的 roles,不阻断请求
   * @param context - 执行上下文
   * @returns true 表示通过,否则抛出 UnauthorizedException
   */
  async canActivate(context: ExecutionContext): Promise<boolean> {
    // @Public() 标记的接口跳过认证(健康检查、公开查询)
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<Request>();
    const token = this.extractTokenFromHeader(request);

    if (!token) {
      throw new UnauthorizedException('缺少认证令牌');
    }

    interface JwtPayload {
      sub: string;
      username: string;
      roles?: string[];
      departmentId?: string;
    }

    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(token);
    } catch {
      throw new UnauthorizedException('认证令牌无效或已过期');
    }

    // 从数据库刷新权限(覆盖 token 内嵌 roles)
    const roles = await this.resolveRolesFromDb(payload.sub, payload.roles ?? []);

    const user: CurrentUserPayload = {
      id: payload.sub,
      username: payload.username,
      roles,
      departmentId: payload.departmentId,
    };

    // 将用户信息挂载到请求对象,供后续装饰器使用
    request.user = user;

    return true;
  }

  /**
   * 根据用户 ID 重新计算权限码列表;查库失败时降级为传入的 token 内嵌值
   */
  private async resolveRolesFromDb(userId: string, fallbackRoles: string[]): Promise<string[]> {
    try {
      const dbUser = await this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          roles: {
            select: {
              role: {
                select: {
                  permissions: {
                    select: { permission: { select: { code: true } } },
                  },
                },
              },
            },
          },
        },
      });
      if (!dbUser) return fallbackRoles;

      const set = new Set<string>();
      for (const userRole of dbUser.roles) {
        for (const rolePermission of userRole.role.permissions) {
          set.add(rolePermission.permission.code);
        }
      }
      return Array.from(set);
    } catch (err) {
      this.logger.warn(
        `刷新用户权限失败,降级使用 token 权限: ${(err as Error).message}`,
      );
      return fallbackRoles;
    }
  }

  /**
   * 从请求头中提取 Bearer Token
   * @param request - Express 请求对象
   * @returns token 字符串或 undefined
   */
  private extractTokenFromHeader(request: Request): string | undefined {
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    return type === 'Bearer' ? token : undefined;
  }
}
