/**
 * PrismaService：对 PrismaClient 的封装
 *
 * - 在 onModuleInit 时连接数据库
 * - 通过 $use 中间件统一实现软删除：
 *   应用层 delete/deleteMany 自动转为 updatedAt + deleted_at 置位，
 *   所有查询自动附加 deleted_at == null 过滤。
 *
 * 注：为使 TypeScript 类型正确，需先运行 `prisma generate` 生成 @prisma/client。
 */

import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  /** 需要启用软删除的模型名（与 schema 中带 deleted_at 的表对应） */
  private readonly softDeleteModels = new Set([
    'user',
    'department',
    'role',
    'permission',
    'document',
    'documentChunk',
    'report',
    'cluster',
    'clusterItem',
    'dailyBrief',
    'monitorTopic',
    'crawlerSite',
    'agentTask',
    'storageObject',
  ]);

  async onModuleInit() {
    await this.$connect();
    this.enableSoftDelete();
    this.logger.log('Prisma 连接已建立');
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  /**
   * 注册软删除中间件
   */
  private enableSoftDelete() {
    // 查询类操作：自动附加 deleted_at == null（除非显式指定）
    this.$use(async (params, next) => {
      const model = params.model;
      if (!model) return next(params);

      const action = params.action;
      const isSoft = this.softDeleteModels.has(model);

      // 写操作的软删除转换
      if (isSoft) {
        if (action === 'delete') {
          params.action = 'update';
          params.args.data = {
            ...(params.args.data ?? {}),
            deleted_at: new Date(),
          };
        }
        if (action === 'deleteMany') {
          params.action = 'updateMany';
          if (params.args.data != null) {
            params.args.data.deleted_at = new Date();
          } else {
            params.args.data = { deleted_at: new Date() };
          }
        }
      }

      // 读操作附加软删除过滤
      if (
        isSoft &&
        ['findUnique', 'findFirst', 'findMany', 'count', 'aggregate', 'groupBy'].includes(
          action,
        )
      ) {
        params.args = params.args || {};
        if (params.args.where) {
          if (params.args.where.deleted_at === undefined) {
            params.args.where.deleted_at = null;
          }
        } else {
          params.args.where = { deleted_at: null };
        }
      }

      // update / updateMany 不能把 deleted_at 记录带回来
      if (isSoft && (action === 'update' || action === 'updateMany')) {
        params.args = params.args || {};
        params.args.where = {
          ...(params.args.where ?? {}),
          deleted_at: null,
        };
      }

      return next(params);
    });
  }
}
