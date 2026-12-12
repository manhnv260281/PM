// Lịch làm việc ngành xây lắp: làm việc từ thứ Hai đến thứ Bảy, nghỉ Chủ nhật.
// Ví dụ prototype: 23/06/2015 -> 30/06/2015 = 7 ngày công; effort = 7 * 8h = 56h.

export const HOURS_PER_DAY = 8;

export function parseDate(s) {
  if (s instanceof Date) return new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate()));
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s));
  if (!m) throw new Error(`Ngày không hợp lệ: ${s}`);
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCMonth() !== +m[2] - 1) throw new Error(`Ngày không hợp lệ: ${s}`);
  return d;
}

export function formatDate(d) {
  return d.toISOString().slice(0, 10);
}

export function isWorkday(d) {
  return parseDate(d).getUTCDay() !== 0; // 0 = Chủ nhật
}

/** Số ngày công (bao gồm cả ngày đầu và ngày cuối) giữa start và finish. */
export function workdaysBetween(start, finish) {
  const s = parseDate(start);
  const f = parseDate(finish);
  if (f < s) return 0;
  const totalDays = Math.round((f - s) / 86400000) + 1;
  const fullWeeks = Math.floor(totalDays / 7);
  let count = fullWeeks * 6;
  const rem = totalDays % 7;
  let dow = (s.getUTCDay() + fullWeeks * 7) % 7;
  for (let i = 0; i < rem; i++) {
    if (dow !== 0) count++;
    dow = (dow + 1) % 7;
  }
  return count;
}

/** Cộng n ngày công (n >= 1 tính cả ngày bắt đầu) => ngày kết thúc. */
export function addWorkdays(start, n) {
  let d = parseDate(start);
  while (d.getUTCDay() === 0) d = new Date(d.getTime() + 86400000);
  let left = Math.max(1, Math.ceil(n)) - 1;
  while (left > 0) {
    d = new Date(d.getTime() + 86400000);
    if (d.getUTCDay() !== 0) left--;
  }
  return formatDate(d);
}

/** Effort mặc định = số ngày công * 8h * số nguồn lực. */
export function defaultEffort(start, finish, resources = 1) {
  return workdaysBetween(start, finish) * HOURS_PER_DAY * Number(resources || 0);
}

/** Số ngày công giao nhau giữa 2 khoảng. */
export function overlapWorkdays(aStart, aEnd, bStart, bEnd) {
  const s = parseDate(aStart) > parseDate(bStart) ? aStart : bStart;
  const e = parseDate(aEnd) < parseDate(bEnd) ? aEnd : bEnd;
  return parseDate(e) < parseDate(s) ? 0 : workdaysBetween(s, e);
}
