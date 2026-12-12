import { describe, it, expect } from 'vitest';
import { workdaysBetween, addWorkdays, defaultEffort, isWorkday, overlapWorkdays, parseDate } from '../../src/lib/workdays.js';

describe('Lịch làm việc (workdays)', () => {
  it('UT-WD-01 | 23/06/2015 → 30/06/2015 (qua 1 Chủ nhật) → 7 ngày công', () => {
    expect(workdaysBetween('2015-06-23', '2015-06-30')).toBe(7);
  });
  it('UT-WD-02 | 01/07/2015 → 31/07/2015 → 27 ngày công (khớp prototype)', () => {
    expect(workdaysBetween('2015-07-01', '2015-07-31')).toBe(27);
  });
  it('UT-WD-03 | 01/07/2015 → 15/07/2015 → 13 ngày công', () => {
    expect(workdaysBetween('2015-07-01', '2015-07-15')).toBe(13);
  });
  it('UT-WD-04 | Cùng một ngày thứ Hai → 1; cùng một ngày Chủ nhật → 0', () => {
    expect(workdaysBetween('2026-12-14', '2026-12-14')).toBe(1);
    expect(workdaysBetween('2026-12-13', '2026-12-13')).toBe(0);
  });
  it('UT-WD-05 | Ngày kết thúc trước ngày bắt đầu → 0', () => {
    expect(workdaysBetween('2026-12-20', '2026-12-10')).toBe(0);
  });
  it('UT-WD-06 | Khoảng dài 1 năm 2026 → 313 ngày công (365 - 52 Chủ nhật)', () => {
    expect(workdaysBetween('2026-01-01', '2026-12-31')).toBe(313);
  });
  it('UT-WD-07 | Effort mặc định = ngày công x 8h x số nguồn lực (7 x 8 x 1 = 56)', () => {
    expect(defaultEffort('2015-06-23', '2015-06-30', 1)).toBe(56);
    expect(defaultEffort('2015-07-01', '2015-07-31', 1)).toBe(216);
    expect(defaultEffort('2015-07-01', '2015-07-15', 2)).toBe(208);
  });
  it('UT-WD-08 | isWorkday: Chủ nhật là ngày nghỉ, thứ Bảy là ngày làm việc', () => {
    expect(isWorkday('2026-12-13')).toBe(false);
    expect(isWorkday('2026-12-12')).toBe(true);
  });
  it('UT-WD-09 | addWorkdays: bắt đầu thứ Bảy + 2 ngày công → thứ Hai (bỏ qua Chủ nhật)', () => {
    expect(addWorkdays('2026-12-12', 2)).toBe('2026-12-14');
    expect(addWorkdays('2026-12-13', 1)).toBe('2026-12-14');
  });
  it('UT-WD-10 | overlapWorkdays: hai khoảng giao nhau 1 tuần → 6 ngày công; không giao → 0', () => {
    expect(overlapWorkdays('2026-12-01', '2026-12-31', '2026-12-07', '2026-12-13')).toBe(6);
    expect(overlapWorkdays('2026-12-01', '2026-12-05', '2026-12-07', '2026-12-13')).toBe(0);
  });
  it('UT-WD-11 | parseDate: ngày không tồn tại (30/02) → lỗi', () => {
    expect(() => parseDate('2026-02-30')).toThrow();
    expect(() => parseDate('abc')).toThrow();
  });
});
