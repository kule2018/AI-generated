/**
 * 对象存储控制器（RustFS）
 *
 * 提供三类上传方式，覆盖不同文件规模场景：
 * 1. POST /storage/upload        —— 小文件经服务端中转上传（<= 50MB）
 * 2. POST /storage/presign-upload —— 大文件由前端直传，服务端仅签发凭证
 * 3. POST /storage/confirm        —— 直传完成后回调登记元数据
 */

import {
  Controller,
  Post,
  Get,
  Delete,
  Param,
  Query,
  Body,
  Res,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiConsumes } from '@nestjs/swagger';
import type { Response } from 'express';

import { StorageService } from './storage.service.js';
import { AuthGuard } from '../../common/guards/auth.guard.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';

/** Multer 上传的文件结构（避免引入 @types/multer 的全局命名空间依赖） */
interface UploadedFileType {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

@ApiTags('对象存储')
@Controller('storage')
@UseGuards(AuthGuard, PermissionsGuard)
@ApiBearerAuth()
export class StorageController {
  /** 服务端中转上传的大小上限：50MB，超出应改用直传 */
  private readonly MAX_PROXY_UPLOAD_SIZE = 50 * 1024 * 1024;

  constructor(private readonly storageService: StorageService) {}

  /**
   * 上传文件（服务端中转）
   *
   * @param file - multipart/form-data 中的文件字段
   * @param body - 业务类型与业务实体 ID
   * @param userId - 当前登录用户 ID
   * @returns 上传结果
   */
  @Post('upload')
  @Permissions('document.create')
  @ApiOperation({ summary: '上传文件到 RustFS' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file'))
  async upload(
    @UploadedFile() file: UploadedFileType,
    @Body() body: { bizType?: string; bizId?: string },
    @CurrentUser('id') userId: string,
  ) {
    if (!file) {
      throw new BadRequestException('未接收到上传文件');
    }

    // 超过阈值时拒绝，引导前端改用预签名直传，防止 Node 进程内存被打满
    if (file.size > this.MAX_PROXY_UPLOAD_SIZE) {
      throw new BadRequestException(
        '文件超过 50MB，请使用 /storage/presign-upload 直传接口',
      );
    }

    return this.storageService.upload({
      buffer: file.buffer,
      fileName: file.originalname,
      mimeType: file.mimetype,
      bizType: body.bizType ?? 'document',
      bizId: body.bizId,
      uploadedBy: userId,
    });
  }

  /**
   * 获取预签名上传地址（前端直传大文件）
   *
   * @param body - 业务类型与文件名
   * @returns 上传 URL 与预分配对象键
   */
  @Post('presign-upload')
  @Permissions('document.create')
  @ApiOperation({ summary: '获取预签名上传地址' })
  getUploadUrl(@Body() body: { bizType?: string; fileName: string }) {
    if (!body.fileName) {
      throw new BadRequestException('fileName 不能为空');
    }
    return this.storageService.getUploadUrl(body.bizType ?? 'document', body.fileName);
  }

  /**
   * 获取预签名下载地址
   *
   * @param objectKey - 对象键
   * @returns 临时访问 URL
   */
  @Get('presign-download')
  @Permissions('document.read')
  @ApiOperation({ summary: '获取预签名下载地址' })
  async getDownloadUrl(@Query('objectKey') objectKey: string) {
    if (!objectKey) {
      throw new BadRequestException('objectKey 不能为空');
    }
    const url = await this.storageService.getDownloadUrl(objectKey);
    return { url };
  }

  /**
   * 直接下载文件（服务端中转）
   *
   * 适用于需要鉴权后再下载、且文件较小的场景（如导出的研报 PDF）。
   *
   * @param objectKey - 对象键
   * @param fileName - 期望的下载文件名
   * @param res - Express 响应对象
   */
  @Get('download')
  @Permissions('document.read')
  @ApiOperation({ summary: '下载文件（服务端中转）' })
  async download(
    @Query('objectKey') objectKey: string,
    @Query('fileName') fileName: string,
    @Res() res: Response,
  ) {
    if (!objectKey) {
      throw new BadRequestException('objectKey 不能为空');
    }

    const buffer = await this.storageService.download(objectKey);
    const name = fileName || objectKey.split('/').pop() || 'download';

    // 中文文件名需按 RFC 5987 编码，否则部分浏览器会乱码
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
    );
    res.setHeader('Content-Length', buffer.length);
    res.end(buffer);
  }

  /**
   * 查询业务实体关联的文件列表
   *
   * @param bizType - 业务类型
   * @param bizId - 业务实体 ID
   * @returns 文件元数据列表
   */
  @Get('list')
  @Permissions('document.read')
  @ApiOperation({ summary: '查询业务关联文件' })
  list(@Query('bizType') bizType: string, @Query('bizId') bizId: string) {
    return this.storageService.listByBiz(bizType, bizId);
  }

  /**
   * 删除文件
   *
   * @param id - storage_objects 主键
   * @returns 删除结果
   */
  @Delete(':id')
  @Permissions('document.delete')
  @ApiOperation({ summary: '删除文件' })
  remove(@Param('id') id: string) {
    return this.storageService.remove(id);
  }
}
