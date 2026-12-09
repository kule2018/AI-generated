/**
 * ============================================
 * 认证服务
 * ============================================
 * 提供登录校验、Token 签发、当前用户信息查询
 */

import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { comparePassword } from '../../utils/crypto.util.js';
import { LoginDto } from './dto/login.dto.js';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  /**
   * 用户登录
   * @param dto - 登录参数（用户名、密码）
   * @returns 返回 accessToken 与用户信息
   */
  async login(dto: LoginDto) {
    // 查询用户名对应的用户（软删除中间件会自动过滤 deleted_at）
    const user = await this.prisma.user.findUnique({
      where: { username: dto.username },
      include: {
        roles: {
          include: {
            role: {
              include: {
                permissions: {
                  include: { permission: true },
                },
              },
            },
          },
        },
      },
    });

    if (!user) {
      throw new UnauthorizedException('用户名或密码错误');
    }

    // 校验账号状态
    if (user.status === 'disabled') {
      throw new UnauthorizedException('账号已被禁用');
    }

    // 校验密码
    const isPasswordValid = await comparePassword(dto.password, user.password_hash);
    if (!isPasswordValid) {
      throw new UnauthorizedException('用户名或密码错误');
    }

    // 提取权限编码列表
    const permissions = new Set<string>();
    for (const userRole of user.roles) {
      for (const rolePermission of userRole.role.permissions) {
        permissions.add(rolePermission.permission.code);
      }
    }

    const payload = {
      sub: user.id,
      username: user.username,
      nickname: user.nickname,
      roles: Array.from(permissions),
      departmentId: user.department_id,
    };

    return {
      accessToken: this.jwtService.sign(payload),
      user: {
        id: user.id,
        username: user.username,
        nickname: user.nickname,
        departmentId: user.department_id,
        roles: Array.from(permissions),
      },
    };
  }

  /**
   * 获取当前登录用户基本信息
   * @param userId - 用户 ID
   * @returns 用户基本信息
   */
  async getProfile(userId: string) {
    return this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        nickname: true,
        email: true,
        status: true,
        department_id: true,
        created_at: true,
      },
    });
  }
}
