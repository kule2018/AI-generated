/**
 * ============================================
 * 加密与哈希工具函数
 * ============================================
 * 提供 bcrypt 密码哈希与随机 Token 生成能力
 */

import bcrypt from 'bcryptjs';

// bcrypt 计算轮次，数值越高越安全但越慢
const SALT_ROUNDS = 10;

/**
 * 对明文密码进行 bcrypt 哈希
 * @param plainPassword - 用户输入的明文密码
 * @returns 返回哈希后的密码字符串
 */
export async function hashPassword(plainPassword: string): Promise<string> {
  const salt = await bcrypt.genSalt(SALT_ROUNDS);
  return bcrypt.hash(plainPassword, salt);
}

/**
 * 校验明文密码与哈希是否匹配
 * @param plainPassword - 用户输入的明文密码
 * @param hashedPassword - 数据库中存储的哈希密码
 * @returns 匹配返回 true，否则返回 false
 */
export async function comparePassword(
  plainPassword: string,
  hashedPassword: string,
): Promise<boolean> {
  return bcrypt.compare(plainPassword, hashedPassword);
}
