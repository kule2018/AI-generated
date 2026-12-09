/**
 * CSV 导出工具(零依赖)
 * 浏览器端生成 CSV 并触发下载,中文自动加 BOM 避免 Excel 乱码
 */

/** 转义 CSV 单元格(逗号/引号/换行) */
function esc(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/**
 * 导出 CSV
 * @param filename 文件名(自动补 .csv)
 * @param headers 表头(中文可)
 * @param rows 数据行(与表头等长,或对象数组+指定 keys)
 */
export function exportCsv(
  filename: string,
  headers: string[],
  rows: (unknown[] | Record<string, unknown>)[],
  keys?: string[],
): void {
  const lines: string[] = [];
  lines.push(headers.map(esc).join(','));
  for (const row of rows) {
    if (Array.isArray(row)) {
      lines.push(row.map(esc).join(','));
    } else {
      lines.push((keys ?? headers.map((_, i) => i)).map((k) => esc((row as any)[k])).join(','));
    }
  }
  // BOM:避免 Excel 打开中文乱码
  const csv = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** 当前时间戳(用于文件名) */
export function stamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
}
