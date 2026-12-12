import { z } from 'zod';
import { badRequest } from './errors.js';

export { z };

export const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày phải có dạng YYYY-MM-DD')
  .refine((s) => !Number.isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().startsWith(s), 'Ngày không hợp lệ');
export const money = z.coerce.number().finite().min(0, 'Giá trị không được âm');
export const id = z.coerce.number().int().positive();

export function parse(schema, data) {
  const r = schema.safeParse(data ?? {});
  if (!r.success) {
    const details = r.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
    throw badRequest('Dữ liệu không hợp lệ: ' + details.map((d) => `${d.field || '(body)'} - ${d.message}`).join('; '), details);
  }
  return r.data;
}
