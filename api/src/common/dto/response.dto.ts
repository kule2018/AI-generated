/**
 * ============================================
 * 统一响应体 DTO
 * ============================================
 * 所有接口统一返回该结构：{ code, message, data, total, page, limit }
 */

export class ApiResponseDto<T = unknown> {
  /**
   * 业务状态码，0 表示成功
   */
  code: number = 0;

  /**
   * 提示信息
   */
  message: string = 'success';

  /**
   * 响应数据
   */
  data!: T;

  /**
   * 总记录数（分页场景）
   */
  total?: number;

  /**
   * 当前页码（分页场景）
   */
  page?: number;

  /**
   * 每页条数（分页场景）
   */
  limit?: number;
}
