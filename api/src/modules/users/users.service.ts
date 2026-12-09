/**
 * ============================================
 * 用户服务
 * ============================================
 * 提供用户的增删改查与角色绑定
 */

import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { hashPassword } from '../../utils/crypto.util.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { QueryUserDto } from './dto/query-user.dto.js';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 创建用户
   * @param dto - 创建用户参数
   * @returns 创建后的用户（不含密码）
   */
  async create(dto: CreateUserDto) {
    // 校验用户名唯一性（软删除过滤已在 PrismaService 中间件中处理）
    const existing = await this.prisma.user.findUnique({
      where: { username: dto.username },
    });
    if (existing) {
      throw new ConflictException('用户名已存在');
    }

    const passwordHash = await hashPassword(dto.password);

    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          username: dto.username,
          password_hash: passwordHash,
          nickname: dto.nickname,
          email: dto.email,
          status: dto.status ?? 'active',
          department_id: dto.departmentId,
        },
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

      // 绑定角色
      if (dto.roleIds && dto.roleIds.length > 0) {
        await tx.userRole.createMany({
          data: dto.roleIds.map((roleId) => ({
            user_id: user.id,
            role_id: roleId,
          })),
        });
      }

      return user;
    });
  }

  /**
   * 分页查询用户列表
   * @param dto - 查询条件
   * @returns 分页结果
   */
  async findAll(dto: QueryUserDto) {
    const { page, limit, keyword, status, departmentId } = dto;

    // 动态构建 where 条件
    const where: Record<string, unknown> = {};
    if (status) where.status = status;
    if (departmentId) where.department_id = departmentId;
    if (keyword) {
      // 注：MySQL 的 utf8mb4_unicode_ci 排序规则本身即大小写不敏感，
      // 无需（也不支持）传入 Prisma 的 mode: 'insensitive' 参数。
      where.OR = [
        { username: { contains: keyword } },
        { nickname: { contains: keyword } },
      ];
    }

    // 并行查询列表与总数，提高效率
    const [data, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { created_at: 'desc' },
        select: {
          id: true,
          username: true,
          nickname: true,
          email: true,
          status: true,
          department_id: true,
          created_at: true,
        },
      }),
      this.prisma.user.count({ where }),
    ]);

    return { data, total, page, limit };
  }

  /**
   * 根据 ID 查询用户
   * @param id - 用户 ID
   * @returns 用户详情
   */
  async findOne(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        username: true,
        nickname: true,
        email: true,
        status: true,
        department_id: true,
        created_at: true,
        roles: {
          select: {
            role: {
              select: { id: true, code: true, name: true },
            },
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('用户不存在');
    }

    return user;
  }

  /**
   * 更新用户
   * @param id - 用户 ID
   * @param dto - 更新参数
   * @returns 更新后的用户
   */
  async update(id: string, dto: UpdateUserDto) {
    await this.findOne(id);

    return this.prisma.$transaction(async (tx) => {
      const updateData: Record<string, unknown> = {};
      if (dto.nickname !== undefined) updateData.nickname = dto.nickname;
      if (dto.email !== undefined) updateData.email = dto.email;
      if (dto.status !== undefined) updateData.status = dto.status;
      if (dto.departmentId !== undefined) updateData.department_id = dto.departmentId;
      if (dto.password) updateData.password_hash = await hashPassword(dto.password);

      const user = await tx.user.update({
        where: { id },
        data: updateData,
        select: {
          id: true,
          username: true,
          nickname: true,
          email: true,
          status: true,
          department_id: true,
          updated_at: true,
        },
      });

      // 更新角色绑定
      if (dto.roleIds) {
        await tx.userRole.deleteMany({ where: { user_id: id } });
        if (dto.roleIds.length > 0) {
          await tx.userRole.createMany({
            data: dto.roleIds.map((roleId) => ({
              user_id: id,
              role_id: roleId,
            })),
          });
        }
      }

      return user;
    });
  }

  /**
   * 删除用户（软删除）
   * @param id - 用户 ID
   */
  async remove(id: string) {
    await this.findOne(id);
    // PrismaService 中间件会将 delete 转为软删除
    await this.prisma.user.delete({ where: { id } });
    return { id };
  }
}
