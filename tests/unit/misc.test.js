import { describe, it, expect } from 'vitest';
import { formatSubprojectCode } from '../../src/lib/sequence.js';
import { hashPassword, verifyPassword } from '../../src/lib/password.js';
import { availabilityStatus, proratedHours, periods } from '../../src/routes/resources.js';
import { parse, z, dateStr } from '../../src/lib/validate.js';

describe('Tiện ích', () => {
  it('UT-SEQ-01 | Mã dự án phụ theo định dạng -## : DAĐT-000001 → DAĐT-000001-01', () => {
    expect(formatSubprojectCode('DAĐT-000001', '-##', 1)).toBe('DAĐT-000001-01');
    expect(formatSubprojectCode('DATM-000002', '.###', 12)).toBe('DATM-000002.012');
  });
  it('UT-PWD-01 | Băm mật khẩu scrypt: đúng mật khẩu → true, sai → false, mỗi lần băm khác salt', () => {
    const h1 = hashPassword('Pm@123');
    expect(verifyPassword('Pm@123', h1)).toBe(true);
    expect(verifyPassword('pm@123', h1)).toBe(false);
    expect(hashPassword('Pm@123')).not.toBe(h1);
    expect(verifyPassword('x', 'garbage')).toBe(false);
  });
  it('UT-RES-01 | Phân loại khả dụng: ≥75% Available, 50-75% Partial, <50% Booked', () => {
    expect(availabilityStatus(90)).toBe('available');
    expect(availabilityStatus(75)).toBe('available');
    expect(availabilityStatus(68)).toBe('partial');
    expect(availabilityStatus(42)).toBe('booked');
  });
  it('UT-RES-02 | Phân bổ giờ theo tỷ lệ ngày công giao nhau', () => {
    const a = { start_date: '2026-12-07', end_date: '2026-12-19', hours: 96 }; // 12 ngày công
    expect(proratedHours(a, '2026-12-07', '2026-12-12')).toBe(48);
    expect(proratedHours(a, '2026-12-20', '2026-12-31')).toBe(0);
  });
  it('UT-RES-03 | Chia khoảng thời gian theo tuần (Thứ 2 → Chủ nhật) và theo ngày', () => {
    const w = periods('2026-12-09', '2026-12-22', 'weeks');
    expect(w).toEqual([
      { start: '2026-12-09', end: '2026-12-13' },
      { start: '2026-12-14', end: '2026-12-20' },
      { start: '2026-12-21', end: '2026-12-22' },
    ]);
    expect(periods('2026-12-09', '2026-12-11', 'days')).toHaveLength(3);
  });
  it('UT-VAL-01 | Kiểm tra dữ liệu: ngày sai định dạng → lỗi 400 kèm chi tiết trường', () => {
    try {
      parse(z.object({ d: dateStr }), { d: '12/12/2026' });
      expect.fail('phải lỗi');
    } catch (e) {
      expect(e.status).toBe(400);
      expect(e.details[0].field).toBe('d');
    }
  });
});
