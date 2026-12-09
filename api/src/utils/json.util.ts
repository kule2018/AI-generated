/**
 * JSON 字段辅助工具
 *
 * 【背景说明】
 * 项目从 PostgreSQL 迁移到 MySQL 后，原本使用原生数组类型（String[]）的字段
 * （如 documents.tags、clusters.keywords）改为 JSON 类型存储。
 * Prisma 读取 JSON 字段时返回的是 `Prisma.JsonValue`（联合类型），
 * 直接当作 string[] 使用会产生 TypeScript 类型错误与潜在运行时异常。
 *
 * 本工具集中处理"JSON <-> 字符串数组"的双向转换与防御性校验，
 * 避免在各业务 Service 中重复编写类型判断逻辑。
 */

/**
 * 将 Prisma 返回的 JSON 值安全转换为字符串数组
 *
 * 兼容以下几种历史/异常数据形态，保证不抛异常：
 * - null / undefined            -> []
 * - 真正的数组 ["a","b"]         -> ["a","b"]
 * - JSON 字符串 '["a","b"]'      -> ["a","b"]（部分驱动可能返回字符串）
 * - 逗号分隔字符串 "a,b"          -> ["a","b"]（兼容旧数据）
 * - 其他非法类型                  -> []
 *
 * @param value - Prisma JSON 字段的原始值
 * @returns 规范化后的字符串数组，永远不为 null
 */
export function toStringArray(value: unknown): string[] {
  // 情况 1：空值直接返回空数组，调用方无需再做判空
  if (value === null || value === undefined) {
    return [];
  }

  // 情况 2：已经是数组，逐项转字符串并过滤空值
  if (Array.isArray(value)) {
    return value
      .map((item) => (typeof item === 'string' ? item : String(item)))
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
  }

  // 情况 3：字符串。可能是 JSON 文本，也可能是逗号分隔的旧格式
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) return [];

    // 以 [ 开头视为 JSON 数组文本，尝试解析
    if (trimmed.startsWith('[')) {
      try {
        const parsed: unknown = JSON.parse(trimmed);
        // 解析成功后递归处理（此时一定走"情况 2"分支）
        return Array.isArray(parsed) ? toStringArray(parsed) : [];
      } catch {
        // 解析失败说明不是合法 JSON，退化为逗号分隔处理
        return splitByComma(trimmed);
      }
    }

    return splitByComma(trimmed);
  }

  // 情况 4：数字、布尔、对象等非预期类型，统一返回空数组
  return [];
}

/**
 * 将字符串数组转换为可直接写入 Prisma JSON 字段的值
 *
 * 说明：写入前做去重与去空，避免脏数据污染标签统计结果。
 *
 * @param list - 待写入的字符串数组，可为空
 * @returns 去重后的字符串数组（Prisma 会自动序列化为 JSON）
 */
export function toJsonArray(list?: string[] | null): string[] {
  if (!list || list.length === 0) return [];

  // 使用 Set 去重，同时过滤空白项
  const unique = new Set(
    list.map((item) => String(item).trim()).filter((item) => item.length > 0),
  );

  return Array.from(unique);
}

/**
 * 按英文/中文逗号切分字符串
 * @param text - 原始文本
 * @returns 切分后的非空片段数组
 */
function splitByComma(text: string): string[] {
  return text
    .split(/[,，]/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

/**
 * 将 Prisma JSON 值安全转换为数字数组（用于向量 embedding）
 *
 * @param value - Prisma JSON 字段原始值
 * @returns 数字数组；无法解析时返回空数组
 */
export function toNumberArray(value: unknown): number[] {
  if (value === null || value === undefined) return [];

  // 数组：逐项转数字，过滤 NaN，保证后续数学运算安全
  if (Array.isArray(value)) {
    const result: number[] = [];
    for (const item of value) {
      const num = typeof item === 'number' ? item : Number(item);
      if (!Number.isNaN(num) && Number.isFinite(num)) {
        result.push(num);
      }
    }
    return result;
  }

  // 字符串：尝试按 JSON 解析
  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value);
      return Array.isArray(parsed) ? toNumberArray(parsed) : [];
    } catch {
      return [];
    }
  }

  return [];
}
