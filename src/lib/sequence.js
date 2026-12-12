import { AppError } from './errors.js';

/**
 * Cấp số chứng từ tiếp theo, khóa dòng để an toàn khi chạy đồng thời.
 * Nếu truyền unique = { table, column }, tự bỏ qua các số đã được nhập tay trùng.
 */
export async function nextNumber(client, code, unique = null) {
  for (let i = 0; i < 1000; i++) {
    const value = await takeNumber(client, code);
    if (!unique) return value;
    const { rows } = await client.query(`SELECT 1 FROM ${unique.table} WHERE ${unique.column} = $1`, [value]);
    if (!rows.length) return value;
  }
  throw new AppError(500, 'SEQUENCE_EXHAUSTED', `Không cấp được số mới cho dãy ${code}`);
}

async function takeNumber(client, code) {
  const { rows } = await client.query(
    `UPDATE number_sequence SET next_value = next_value + 1
      WHERE code = $1
      RETURNING prefix, digits, next_value - 1 AS value`,
    [code]
  );
  if (!rows.length) throw new AppError(500, 'SEQUENCE_MISSING', `Chưa khai báo dãy số ${code}`);
  const { prefix, digits, value } = rows[0];
  return prefix + String(value).padStart(digits, '0');
}

/** Định dạng mã dự án phụ: DAĐT-000001 + '-##' + 1 => DAĐT-000001-01 */
export function formatSubprojectCode(parentCode, format, n) {
  const hashes = (format.match(/#+/) || ['##'])[0];
  return parentCode + format.replace(hashes, String(n).padStart(hashes.length, '0'));
}
