/**
 * ============================================
 * RustFS 对象存储服务
 * ============================================
 *
 * 【为什么用 AWS S3 SDK 访问 RustFS】
 * RustFS 是 Rust 编写的高性能分布式对象存储，完整实现了 S3 标准协议
 * （含 SigV4 签名、分片上传、预签名 URL）。因此无需专用 SDK，
 * 直接使用官方 @aws-sdk/client-s3 即可，好处是：
 *   1. 生态成熟、类型完备、社区维护活跃；
 *   2. 未来若切换到 MinIO / AWS S3 / 阿里云 OSS，只需改环境变量，代码零改动。
 *
 * 【关键配置差异】
 * 对接自建存储（RustFS/MinIO）时必须设置 forcePathStyle = true。
 * 原因：AWS S3 默认使用"虚拟主机风格"寻址（bucket.endpoint/key），
 * 依赖 DNS 泛域名解析；自建服务通常只有一个 IP/域名，
 * 必须改用"路径风格"（endpoint/bucket/key）才能正确路由。
 *
 * 【数据一致性设计】
 * 文件本体存 RustFS，元数据存 MySQL storage_objects 表。
 * 上传采用"先传对象、后写元数据"顺序：
 *   - 若写库失败，会回滚删除已上传对象，避免产生孤儿文件；
 *   - 反之若先写库再上传，失败时会留下指向空文件的脏记录，危害更大。
 */

import {
  Injectable,
  Logger,
  OnModuleInit,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  CreateBucketCommand,
  HeadBucketCommand,
} from '@aws-sdk/client-s3';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import { Readable } from 'node:stream';

import { PrismaService } from '../../common/prisma/prisma.service.js';

/** 上传参数 */
export interface UploadOptions {
  /** 文件二进制内容 */
  buffer: Buffer;
  /** 原始文件名（用于保留扩展名与下载还原） */
  fileName: string;
  /** MIME 类型 */
  mimeType?: string;
  /** 业务类型：document / report_export / brief_export / avatar */
  bizType: string;
  /** 业务实体 ID */
  bizId?: string;
  /** 上传人 ID */
  uploadedBy?: string;
  /** 指定存储桶，默认使用配置的主桶 */
  bucket?: string;
}

/** 上传结果 */
export interface UploadResult {
  /** storage_objects 主键 */
  id: string;
  bucket: string;
  objectKey: string;
  fileName: string;
  fileSize: number;
  mimeType?: string;
  sha256: string;
  /** 是否命中秒传（内容已存在，未重复上传） */
  reused: boolean;
}

@Injectable()
export class StorageService implements OnModuleInit {
  private readonly logger = new Logger(StorageService.name);

  /** S3 协议客户端（指向 RustFS 端点） */
  private readonly client: S3Client;

  /** 默认存储桶 */
  private readonly defaultBucket: string;

  /** 预签名 URL 有效期（秒） */
  private readonly urlExpiresIn: number;

  /** 是否在启动时自动创建缺失的桶 */
  private readonly autoCreateBucket: boolean;

  /** RustFS 端点（完整 URL，如 http://localhost:9000） */
  private readonly endpoint: string;

  /** 区域（签名占位） */
  private readonly region: string;

  /** 访问密钥 ID */
  private readonly accessKey: string;

  /** 私密访问密钥 */
  private readonly secretKey: string;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    const endpoint = this.config.get<string>('storage.endpoint') ?? 'http://localhost:9000';
    this.endpoint = endpoint;
    this.region = this.config.get<string>('storage.region') ?? 'us-east-1';
    this.accessKey = this.config.get<string>('storage.accessKey') ?? '';
    this.secretKey = this.config.get<string>('storage.secretKey') ?? '';
    this.defaultBucket = this.config.get<string>('storage.bucket') ?? 'zhilan-ai';
    this.urlExpiresIn = this.config.get<number>('storage.urlExpiresIn') ?? 3600;
    this.autoCreateBucket = this.config.get<boolean>('storage.autoCreateBucket') ?? true;

    this.client = new S3Client({
      endpoint,
      // RustFS 为自建服务，region 仅作签名占位，任意合法值均可
      region: this.config.get<string>('storage.region') ?? 'us-east-1',
      credentials: {
        accessKeyId: this.config.get<string>('storage.accessKey') ?? '',
        secretAccessKey: this.config.get<string>('storage.secretKey') ?? '',
      },
      // 关键：自建对象存储必须使用路径风格寻址
      forcePathStyle: true,
    });

    this.logger.log(`RustFS 客户端已初始化: ${endpoint} / bucket=${this.defaultBucket}`);
  }

  /**
   * 模块启动钩子：确保默认桶存在
   *
   * 说明：这里的失败不抛异常中断进程，仅告警。
   * 因为对象存储可能比 API 服务启动更慢（尤其 docker-compose 场景），
   * 首次上传时会再次尝试建桶，具备自愈能力。
   */
  async onModuleInit(): Promise<void> {
    if (!this.autoCreateBucket) return;

    try {
      await this.ensureBucket(this.defaultBucket);
    } catch (error) {
      this.logger.warn(
        `启动时检查存储桶失败（将在首次上传时重试）: ${(error as Error).message}`,
      );
    }
  }

  /**
   * 确保存储桶存在，不存在则创建
   *
   * @param bucket - 桶名
   */
  async ensureBucket(bucket: string): Promise<void> {
    try {
      // HeadBucket 命中说明桶已存在，直接返回
      await this.client.send(new HeadBucketCommand({ Bucket: bucket }));
    } catch {
      // 404/403 均视为"不存在或无权访问"，尝试创建
      await this.client.send(new CreateBucketCommand({ Bucket: bucket }));
      this.logger.log(`已创建存储桶: ${bucket}`);
    }
  }

  /**
   * 上传文件到 RustFS 并登记元数据
   *
   * 完整流程：
   * 1. 计算内容 SHA256 → 查库判断是否已存在相同内容（秒传）；
   * 2. 生成按日期分层的对象键，避免单目录下对象过多影响列举性能；
   * 3. PutObject 上传二进制；
   * 4. 写入 storage_objects 元数据表；若失败则回滚删除已上传对象。
   *
   * @param options - 上传参数
   * @returns 上传结果，含对象键与是否秒传标记
   */
  async upload(options: UploadOptions): Promise<UploadResult> {
    const bucket = options.bucket ?? this.defaultBucket;

    // ---------- 步骤 1：内容摘要与秒传判断 ----------
    const sha256 = createHash('sha256').update(options.buffer).digest('hex');

    const existing = await this.prisma.storageObject.findFirst({
      where: { sha256, bucket, deleted_at: null },
    });

    if (existing) {
      // 命中秒传：复用已有对象，仅为新业务实体登记一条元数据记录，
      // 不重复占用存储空间（多条记录指向同一 object_key）
      const record = await this.prisma.storageObject.create({
        data: {
          bucket,
          object_key: existing.object_key,
          file_name: options.fileName,
          file_size: options.buffer.length,
          mime_type: options.mimeType,
          sha256,
          biz_type: options.bizType,
          biz_id: options.bizId,
          uploaded_by: options.uploadedBy,
        },
      });

      this.logger.log(`秒传命中: ${existing.object_key}`);
      return {
        id: record.id,
        bucket,
        objectKey: existing.object_key,
        fileName: options.fileName,
        fileSize: options.buffer.length,
        mimeType: options.mimeType,
        sha256,
        reused: true,
      };
    }

    // ---------- 步骤 2：生成对象键 ----------
    const objectKey = this.buildObjectKey(options.bizType, options.fileName);

    // ---------- 步骤 3：上传二进制 ----------
    await this.ensureBucket(bucket);
    try {
      await this.client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: objectKey,
          Body: options.buffer,
          ContentType: options.mimeType ?? 'application/octet-stream',
          // 自定义元数据便于在存储侧排查来源；
          // S3 元数据仅支持 ASCII，中文文件名需 URL 编码后再存
          Metadata: {
            'origin-name': encodeURIComponent(options.fileName),
            'biz-type': options.bizType,
          },
        }),
      );
    } catch (error) {
      this.logger.error(`上传对象失败: ${(error as Error).message}`);
      throw new InternalServerErrorException('文件上传失败，请稍后重试');
    }

    // ---------- 步骤 4：写元数据（失败则回滚删除对象） ----------
    try {
      const record = await this.prisma.storageObject.create({
        data: {
          bucket,
          object_key: objectKey,
          file_name: options.fileName,
          file_size: options.buffer.length,
          mime_type: options.mimeType,
          sha256,
          biz_type: options.bizType,
          biz_id: options.bizId,
          uploaded_by: options.uploadedBy,
        },
      });

      return {
        id: record.id,
        bucket,
        objectKey,
        fileName: options.fileName,
        fileSize: options.buffer.length,
        mimeType: options.mimeType,
        sha256,
        reused: false,
      };
    } catch (error) {
      // 补偿事务：元数据入库失败时清理已上传对象，防止产生孤儿文件
      await this.client
        .send(new DeleteObjectCommand({ Bucket: bucket, Key: objectKey }))
        .catch(() => undefined);

      this.logger.error(`元数据入库失败，已回滚对象: ${(error as Error).message}`);
      throw new InternalServerErrorException('文件登记失败，请稍后重试');
    }
  }

  /**
   * 下载文件内容到内存 Buffer
   *
   * 注意：仅适用于中小文件（如导出的 PDF/Word）。
   * 大文件应改用 getDownloadUrl 让客户端直连存储，避免占用 API 进程内存与带宽。
   *
   * @param objectKey - 对象键
   * @param bucket - 桶名，默认主桶
   * @returns 文件二进制内容
   */
  async download(objectKey: string, bucket?: string): Promise<Buffer> {
    const target = bucket ?? this.defaultBucket;

    try {
      const response = await this.client.send(
        new GetObjectCommand({ Bucket: target, Key: objectKey }),
      );

      if (!response.Body) {
        throw new NotFoundException('文件内容为空');
      }

      // SDK v3 返回的是流，需手动聚合为 Buffer
      return await this.streamToBuffer(response.Body as Readable);
    } catch (error) {
      this.logger.error(`下载对象失败 ${objectKey}: ${(error as Error).message}`);
      throw new NotFoundException('文件不存在或已被删除');
    }
  }

  /**
   * 生成 SigV4 查询参数预签名 URL（自实现，避免依赖 s3-request-presigner）
   *
   * 算法说明（AWS Signature V4 查询参数预签名）：
   *   1. 由访问密钥、日期、区域、服务(s3)派生出签名密钥 signingKey；
   *   2. 将 method、路径、待签名查询串、host 头构造为规范请求(CanonicalRequest)；
   *   3. 对规范请求做 SHA256 后，结合范围字符串生成待签字符串(StringToSign)；
   *   4. 用 signingKey 对 StringToSign 做 HMAC 得到十六进制签名；
   *   5. 将签名与 X-Amz-* 查询参数拼回 URL，客户端在有效期内携带即可访问。
   *
   * 该实现与 @aws-sdk/s3-request-presigner 等价，且对 RustFS/MinIO/S3 均兼容。
   *
   * @param method - HTTP 方法（GET 下载 / PUT 上传）
   * @param bucket - 桶名
   * @param key - 对象键
   * @param expiresIn - 有效期（秒）
   * @returns 完整的预签名 URL
   */
  private signQueryUrl(method: 'GET' | 'PUT', bucket: string, key: string, expiresIn: number): string {
    const amzDate = this.amzDateNow();
    const dateStamp = amzDate.slice(0, 8);
    const credentialScope = `${dateStamp}/${this.region}/s3/aws4_request`;
    const credential = `${this.accessKey}/${credentialScope}`;

    // 路径风格寻址：endpoint/bucket/key，key 需做 URI 编码但保留 '/'
    const encodedKey = encodeURIComponent(key).replace(/%2F/g, '/');
    const url = new URL(this.endpoint);
    const host = url.host;
    const path = `/${bucket}/${encodedKey}`;

    // 待签名查询参数（必须按字典序排列）
    const params: Record<string, string> = {
      'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
      'X-Amz-Credential': credential,
      'X-Amz-Date': amzDate,
      'X-Amz-Expires': String(expiresIn),
      'X-Amz-SignedHeaders': 'host',
    };
    const sortedKeys = Object.keys(params).sort();
    const canonicalQuery = sortedKeys
      .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(params[k])}`)
      .join('&');

    const payloadHash = 'UNSIGNED-PAYLOAD';
    const canonicalHeaders = `host:${host}\n`;
    const signedHeaders = 'host';

    const canonicalRequest = [
      method,
      path,
      canonicalQuery,
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join('\n');

    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      credentialScope,
      createHash('sha256').update(canonicalRequest).digest('hex'),
    ].join('\n');

    const signingKey = this.deriveSigningKey(dateStamp);
    const signature = createHmac('sha256', signingKey)
      .update(stringToSign)
      .digest('hex');

    return `${this.endpoint}${path}?${canonicalQuery}&X-Amz-Signature=${signature}`;
  }

  /** 生成 AWS 风格的当前时间戳（YYYYMMDDTHHMMSSZ，UTC） */
  private amzDateNow(): string {
    return new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  }

  /**
   * 派生 SigV4 签名密钥
   * signingKey = HMAC(HMAC(HMAC(HMAC("AWS4"+secretKey, date), region), "s3"), "aws4_request")
   */
  private deriveSigningKey(dateStamp: string): Buffer {
    const kDate = createHmac('sha256', `AWS4${this.secretKey}`).update(dateStamp).digest();
    const kRegion = createHmac('sha256', kDate).update(this.region).digest();
    const kService = createHmac('sha256', kRegion).update('s3').digest();
    return createHmac('sha256', kService).update('aws4_request').digest();
  }

  /**
   * 生成预签名下载 URL
   *
   * 使用场景：前端直接从 RustFS 拉取文件，不经过 API 服务中转，
   * 既降低服务端压力，又能通过有效期控制访问权限（无需公开桶）。
   *
   * @param objectKey - 对象键
   * @param expiresIn - 有效期（秒），默认取配置值
   * @param bucket - 桶名
   * @returns 带签名的临时访问地址
   */
  async getDownloadUrl(
    objectKey: string,
    expiresIn?: number,
    bucket?: string,
  ): Promise<string> {
    return this.signQueryUrl('GET', bucket ?? this.defaultBucket, objectKey, expiresIn ?? this.urlExpiresIn);
  }

  /**
   * 生成预签名上传 URL
   *
   * 使用场景：大文件由前端直传 RustFS，API 只负责签发凭证与登记元数据，
   * 避免文件流经 Node 进程造成内存与带宽瓶颈。
   *
   * @param bizType - 业务类型（决定对象键前缀）
   * @param fileName - 原始文件名
   * @param expiresIn - 有效期（秒）
   * @returns 上传地址与预分配的对象键
   */
  async getUploadUrl(
    bizType: string,
    fileName: string,
    expiresIn?: number,
  ): Promise<{ url: string; objectKey: string; bucket: string }> {
    const bucket = this.defaultBucket;
    const objectKey = this.buildObjectKey(bizType, fileName);

    await this.ensureBucket(bucket);

    const url = this.signQueryUrl('PUT', bucket, objectKey, expiresIn ?? this.urlExpiresIn);

    return { url, objectKey, bucket };
  }

  /**
   * 删除文件
   *
   * 删除策略（重要）：
   * 因为存在"秒传"机制，多条元数据记录可能指向同一个物理对象。
   * 因此先软删元数据，再检查是否还有其他记录引用该 object_key：
   * 只有引用计数归零时，才真正删除 RustFS 上的物理对象。
   *
   * @param id - storage_objects 主键
   * @returns 被删除的记录 ID 与是否清理了物理文件
   */
  async remove(id: string): Promise<{ id: string; physicalDeleted: boolean }> {
    const record = await this.prisma.storageObject.findUnique({ where: { id } });
    if (!record) {
      throw new NotFoundException('文件记录不存在');
    }

    // 软删元数据（PrismaService 中间件会把 delete 转为设置 deleted_at）
    await this.prisma.storageObject.delete({ where: { id } });

    // 统计仍在引用该对象的有效记录数
    const refCount = await this.prisma.storageObject.count({
      where: {
        bucket: record.bucket,
        object_key: record.object_key,
        deleted_at: null,
      },
    });

    if (refCount > 0) {
      // 仍有其他业务引用，保留物理文件
      return { id, physicalDeleted: false };
    }

    try {
      await this.client.send(
        new DeleteObjectCommand({ Bucket: record.bucket, Key: record.object_key }),
      );
      return { id, physicalDeleted: true };
    } catch (error) {
      // 物理删除失败不回滚元数据软删除：
      // 残留对象可由后续的清理任务扫描处理，不应阻塞业务流程
      this.logger.warn(`物理对象删除失败 ${record.object_key}: ${(error as Error).message}`);
      return { id, physicalDeleted: false };
    }
  }

  /**
   * 查询对象是否存在于存储端
   *
   * @param objectKey - 对象键
   * @param bucket - 桶名
   * @returns 存在返回 true
   */
  async exists(objectKey: string, bucket?: string): Promise<boolean> {
    try {
      await this.client.send(
        new HeadObjectCommand({ Bucket: bucket ?? this.defaultBucket, Key: objectKey }),
      );
      return true;
    } catch {
      return false;
    }
  }

  /**
   * 按业务实体查询关联文件列表
   *
   * @param bizType - 业务类型
   * @param bizId - 业务实体 ID
   * @returns 文件元数据列表
   */
  async listByBiz(bizType: string, bizId: string) {
    return this.prisma.storageObject.findMany({
      where: { biz_type: bizType, biz_id: bizId, deleted_at: null },
      orderBy: { created_at: 'desc' },
    });
  }

  /**
   * 构建对象键
   *
   * 命名规则：{bizType}/{YYYY}/{MM}/{uuid}{ext}
   * 设计考量：
   *   - 按业务类型 + 年月分层，避免单个"目录"下对象过多导致列举变慢；
   *   - 使用 UUID 而非原始文件名，规避中文/特殊字符导致的编码问题与覆盖风险；
   *   - 保留原扩展名，便于存储端与 CDN 正确推断 Content-Type。
   *
   * @param bizType - 业务类型
   * @param fileName - 原始文件名
   * @returns 桶内唯一对象键
   */
  private buildObjectKey(bizType: string, fileName: string): string {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');

    // 扩展名统一转小写，并过滤掉异常长度（防止构造超长键名）
    const ext = extname(fileName).toLowerCase().slice(0, 12);

    // 业务类型只保留安全字符，避免路径穿越
    const safeBizType = bizType.replace(/[^a-zA-Z0-9_-]/g, '') || 'misc';

    return `${safeBizType}/${year}/${month}/${randomUUID()}${ext}`;
  }

  /**
   * 将可读流聚合为 Buffer
   *
   * @param stream - Node 可读流
   * @returns 完整的二进制内容
   */
  private async streamToBuffer(stream: Readable): Promise<Buffer> {
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as ArrayBufferLike));
    }
    return Buffer.concat(chunks);
  }
}
