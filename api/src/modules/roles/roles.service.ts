/**
 * 角色权限服务
 */

import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service.js';

interface CreateRoleDto {
  code: string;
  name: string;
  description?: string;
  permissionIds?: string[];
}

interface UpdateRoleDto {
  name?: string;
  description?: string;
  permissionIds?: string[];
}

@Injectable()
export class RolesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 创建角色并绑定权限
   * @param dto - 角色信息
   * @returns 创建的角色
   */
  async create(dto: CreateRoleDto) {
    return this.prisma.$transaction(async (tx) => {
      const role = await tx.role.create({
        data: {
          code: dto.code,
          name: dto.name,
          description: dto.description,
          updated_at: new Date(),
        },
      });

      if (dto.permissionIds && dto.permissionIds.length > 0) {
        await tx.rolePermission.createMany({
          data: dto.permissionIds.map((permissionId) => ({
            role_id: role.id,
            permission_id: permissionId,
          })),
        });
      }

      return role;
    });
  }

  /**
   * 查询全部角色与权限
   * @returns 角色列表
   */
  async findAll() {
    return this.prisma.role.findMany({
      include: {
        permissions: {
          select: {
            permission: {
              select: { id: true, code: true, name: true, module: true },
            },
          },
        },
      },
      orderBy: { created_at: 'asc' },
    });
  }

  /**
   * 查询全部权限清单
   * @returns 权限列表
   */
  async findPermissions() {
    return this.prisma.permission.findMany({
      orderBy: [{ module: 'asc' }, { code: 'asc' }],
    });
  }

  /**
   * 更新角色与权限
   * @param id - 角色 ID
   * @param dto - 更新参数
   * @returns 更新后的角色
   */
  async update(id: string, dto: UpdateRoleDto) {
    const existing = await this.prisma.role.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('角色不存在');
    }

    return this.prisma.$transaction(async (tx) => {
      const role = await tx.role.update({
        where: { id },
        data: {
          name: dto.name,
          description: dto.description,
        },
      });

      if (dto.permissionIds) {
        await tx.rolePermission.deleteMany({ where: { role_id: id } });
        if (dto.permissionIds.length > 0) {
          await tx.rolePermission.createMany({
            data: dto.permissionIds.map((permissionId) => ({
              role_id: id,
              permission_id: permissionId,
            })),
          });
        }
      }

      return role;
    });
  }

  /**
   * 删除角色
   * @param id - 角色 ID
   */
  async remove(id: string) {
    const existing = await this.prisma.role.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('角色不存在');
    }
    await this.prisma.role.delete({ where: { id } });
    return { id };
  }
}
