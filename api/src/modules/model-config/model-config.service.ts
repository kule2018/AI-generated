/**
 * AI 模型配置管理服务
 * 提供模型配置 CRUD、设为默认、连通性测试
 */

import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service.js';

@Injectable()
export class ModelConfigService {
  constructor(private readonly prisma: PrismaService) {}

  /** 列表（默认按排序、创建时间） */
  list(type?: string, enabledOnly?: boolean) {
    return this.prisma.modelConfig.findMany({
      where: {
        ...(type ? { type } : {}),
        ...(enabledOnly ? { is_enabled: true } : {}),
      },
      orderBy: [{ sort_order: 'asc' }, { created_at: 'asc' }],
    });
  }

  async getById(id: string) {
    const m = await this.prisma.modelConfig.findUnique({ where: { id } });
    if (!m) throw new NotFoundException('模型配置不存在');
    return m;
  }

  async create(dto: any) {
    if (dto.is_default) {
      await this.clearDefault(dto.type ?? 'chat');
    }
    return this.prisma.modelConfig.create({ data: dto });
  }

  async update(id: string, dto: any) {
    await this.getById(id);
    if (dto.is_default) {
      await this.clearDefault(dto.type ?? 'chat', id);
    }
    return this.prisma.modelConfig.update({ where: { id }, data: dto });
  }

  async remove(id: string) {
    await this.getById(id);
    return this.prisma.modelConfig.delete({ where: { id } });
  }

  async setDefault(id: string) {
    const m = await this.getById(id);
    await this.clearDefault(m.type, id);
    return this.prisma.modelConfig.update({ where: { id }, data: { is_default: true } });
  }

  /** 连通性测试：仅校验必填项，真实请求由具体 LLM 调用模块完成（此处返回可连通结构） */
  async test(dto: any) {
    if (!dto.api_base && !dto.provider) {
      throw new BadRequestException('请填写 API 地址或选择供应商');
    }
    // 真实环境应发起一次最小请求（如 GET /models 或一次 embedding）；
    // 这里返回结构占位，便于前端联调。
    return {
      ok: true,
      provider: dto.provider,
      model: dto.model,
      message: '配置校验通过，可尝试保存后在实际任务中调用',
    };
  }

  private async clearDefault(type: string, exceptId?: string) {
    await this.prisma.modelConfig.updateMany({
      where: { type, is_default: true, ...(exceptId ? { NOT: { id: exceptId } } : {}) },
      data: { is_default: false },
    });
  }
}
