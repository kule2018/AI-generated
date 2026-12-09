/**
 * 部门服务：提供部门树查询、CRUD
 */

import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service.js';

interface CreateDepartmentDto {
  name: string;
  parentId?: string;
}

interface UpdateDepartmentDto {
  name?: string;
  parentId?: string;
}

@Injectable()
export class DepartmentsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 创建部门
   * @param dto - 部门名称与父部门
   * @returns 创建的部门
   */
  async create(dto: CreateDepartmentDto) {
    let path = `/${dto.name}`;

    if (dto.parentId) {
      const parent = await this.prisma.department.findUnique({
        where: { id: dto.parentId },
      });
      if (!parent) {
        throw new NotFoundException('父部门不存在');
      }
      path = `${parent.path}/${dto.name}`;
    }

    return this.prisma.department.create({
      data: {
        name: dto.name,
        parent_id: dto.parentId,
        path,
        updated_at: new Date(),
      },
    });
  }

  /**
   * 查询全部部门树
   * @returns 部门树结构
   */
  async findTree() {
    const departments = await this.prisma.department.findMany({
      orderBy: { created_at: 'asc' },
      select: {
        id: true,
        name: true,
        parent_id: true,
        path: true,
        created_at: true,
      },
    });

    return this.buildTree(departments, null);
  }

  /**
   * 构建部门树
   * @param list - 部门列表
   * @param parentId - 父部门 ID
   * @returns 树节点数组
   */
  private buildTree(
    list: {
      id: string;
      name: string;
      parent_id: string | null;
      path: string;
      created_at: Date;
    }[],
    parentId: string | null,
  ): Array<{
    id: string;
    name: string;
    parent_id: string | null;
    path: string;
    created_at: Date;
    children: unknown[];
  }> {
    return list
      .filter((item) => item.parent_id === parentId)
      .map((item) => ({
        ...item,
        children: this.buildTree(list, item.id),
      }));
  }

  /**
   * 更新部门
   * @param id - 部门 ID
   * @param dto - 更新参数
   * @returns 更新后的部门
   */
  async update(id: string, dto: UpdateDepartmentDto) {
    const existing = await this.prisma.department.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('部门不存在');
    }

    let path = existing.path;
    if (dto.parentId !== undefined && dto.parentId !== existing.parent_id) {
      if (dto.parentId === id) {
        throw new ConflictException('不能将自身设为父部门');
      }
      const parent = dto.parentId
        ? await this.prisma.department.findUnique({ where: { id: dto.parentId } })
        : null;
      path = parent ? `${parent.path}/${dto.name ?? existing.name}` : `/${dto.name ?? existing.name}`;
    } else if (dto.name) {
      path = existing.path.replace(/\/[^/]+$/, `/${dto.name}`);
    }

    return this.prisma.department.update({
      where: { id },
      data: {
        name: dto.name,
        parent_id: dto.parentId,
        path,
        updated_at: new Date(),
      },
    });
  }

  /**
   * 删除部门（软删除）
   * @param id - 部门 ID
   */
  async remove(id: string) {
    await this.update(id, {}); // 触发存在性校验
    await this.prisma.department.delete({ where: { id } });
    return { id };
  }
}
