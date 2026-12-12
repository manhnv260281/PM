import { Router } from 'express';
import { query, tx } from '../db.js';
import { canManage } from '../lib/auth.js';
import { parse, z, dateStr, id } from '../lib/validate.js';
import { notFound, unprocessable, badRequest } from '../lib/errors.js';
import { workdaysBetween, overlapWorkdays, parseDate, formatDate } from '../lib/workdays.js';
import { assertProjectOpen } from './projects.js';
import { round2 } from '../lib/wbs.js';

const r = Router();

/** Phân loại khả năng đáp ứng theo % thời gian còn trống. */
export function availabilityStatus(pctAvailable) {
  if (pctAvailable >= 75) return 'available';
  if (pctAvailable >= 50) return 'partial';
  return 'booked';
}

/** Giờ đã book của một assignment rơi vào khoảng [start, end] (phân bổ đều theo ngày công). */
export function proratedHours(a, start, end) {
  const total = workdaysBetween(a.start_date, a.end_date);
  if (total === 0) return 0;
  return (Number(a.hours) * overlapWorkdays(a.start_date, a.end_date, start, end)) / total;
}

/** Tính năng lực/khả dụng của nhân sự trong khoảng thời gian. */
export async function workerAvailability(db, { start, end, workerIds = null, department = null, legalEntity = null, excludeAssignmentId = null }) {
  const params = [];
  const where = ['w.is_active'];
  if (workerIds) { params.push(workerIds); where.push(`w.id = ANY($${params.length})`); }
  if (department) { params.push(department); where.push(`w.department = $${params.length}`); }
  if (legalEntity) { params.push(legalEntity); where.push(`w.legal_entity = $${params.length}`); }
  const workers = (await db.query(`SELECT w.* FROM worker w WHERE ${where.join(' AND ')} ORDER BY w.full_name`, params)).rows;
  const assigns = (await db.query(
    `SELECT a.*, t.name AS task_name, p.code AS project_code FROM resource_assignment a
       JOIN wbs_task t ON t.id = a.task_id JOIN project p ON p.id = t.project_id
      WHERE a.status = 'active' AND a.start_date <= $2 AND a.end_date >= $1 AND a.id <> $3`,
    [start, end, excludeAssignmentId ?? 0])).rows;
  const days = workdaysBetween(start, end);
  return workers.map((w) => {
    const mine = assigns.filter((a) => a.worker_id === w.id);
    const capacity = days * Number(w.hours_per_day);
    const hard = mine.filter((a) => a.booking_type === 'hard').reduce((s, a) => s + proratedHours(a, start, end), 0);
    const soft = mine.filter((a) => a.booking_type === 'soft').reduce((s, a) => s + proratedHours(a, start, end), 0);
    const available = Math.max(0, capacity - hard - soft);
    const pct = capacity > 0 ? (available / capacity) * 100 : 0;
    return {
      worker_id: w.id, code: w.code, full_name: w.full_name, legal_entity: w.legal_entity, department: w.department,
      hourly_cost: Number(w.hourly_cost), capacity_hours: round2(capacity), hard_booked: round2(hard), soft_booked: round2(soft),
      available_hours: round2(available), available_for_hard: round2(Math.max(0, capacity - hard)),
      percent_available: round2(pct), status: availabilityStatus(pct),
      assignments: mine.map((a) => ({ id: a.id, project_code: a.project_code, task_name: a.task_name, booking_type: a.booking_type,
                                      start_date: a.start_date, end_date: a.end_date, hours: Number(a.hours) })),
    };
  });
}

/** Chia khoảng thời gian thành các tuần (thứ Hai - Chủ nhật) hoặc ngày. */
export function periods(start, end, view = 'weeks') {
  const out = [];
  let s = parseDate(start);
  const e = parseDate(end);
  while (s <= e) {
    let pe;
    if (view === 'days') pe = s;
    else {
      const dow = s.getUTCDay(); // 0 CN
      pe = new Date(s.getTime() + ((7 - dow) % 7) * 86400000);
    }
    if (pe > e) pe = e;
    out.push({ start: formatDate(s), end: formatDate(pe) });
    s = new Date(pe.getTime() + 86400000);
  }
  return out;
}

r.get('/workers/availability', async (req, res) => {
  const q = parse(z.object({
    start: dateStr, end: dateStr, department: z.string().optional(), legal_entity: z.string().optional(),
    worker_id: id.optional(), view: z.enum(['weeks', 'days']).default('weeks'),
  }), req.query);
  if (q.end < q.start) throw badRequest('Khoảng thời gian không hợp lệ');
  if (workdaysBetween(q.start, q.end) > 400) throw badRequest('Khoảng thời gian tối đa ~ 400 ngày công');
  const args = { start: q.start, end: q.end, department: q.department, legalEntity: q.legal_entity, workerIds: q.worker_id ? [q.worker_id] : null };
  const summary = await workerAvailability({ query }, args);
  const ps = periods(q.start, q.end, q.view);
  for (const w of summary) {
    w.periods = ps.map((p) => {
      const cap = workdaysBetween(p.start, p.end) * (w.capacity_hours / Math.max(1, workdaysBetween(q.start, q.end)));
      const booked = w.assignments.reduce((s, a) => s + proratedHours(a, p.start, p.end), 0);
      return { ...p, capacity: round2(cap), booked: round2(booked), percent_available: cap ? round2(Math.max(0, cap - booked) / cap * 100) : 0 };
    });
  }
  res.json(summary);
});

async function loadLeafTask(c, taskId) {
  const { rows } = await c.query('SELECT * FROM wbs_task WHERE id = $1 FOR UPDATE', [taskId]);
  if (!rows.length) throw notFound('Task');
  const t = rows[0];
  const kids = await c.query('SELECT 1 FROM wbs_task WHERE parent_id = $1 LIMIT 1', [t.id]);
  if (kids.rows.length) throw unprocessable('Chỉ phân bổ nhân sự cho task chi tiết (không phải task tổng hợp)');
  if (t.status === 'completed') throw unprocessable('Task đã hoàn thành, không phân bổ thêm nhân sự');
  await assertProjectOpen(c, t.project_id);
  return t;
}

async function assignedHours(c, taskId) {
  const { rows: [{ h }] } = await c.query(
    `SELECT COALESCE(SUM(hours),0) AS h FROM resource_assignment WHERE task_id = $1 AND status = 'active'`, [taskId]);
  return Number(h);
}

export async function assignWorker(c, task, { worker_id, booking_type, hours, start_date, end_date }, userId) {
  const start = start_date ?? task.start_date;
  const end = end_date ?? task.finish_date;
  if (end < start) throw unprocessable('Ngày kết thúc phải >= ngày bắt đầu');
  if (start < task.start_date || end > task.finish_date) throw unprocessable('Thời gian phân bổ phải nằm trong thời gian của task');
  const dup = await c.query(
    `SELECT 1 FROM resource_assignment WHERE task_id=$1 AND worker_id=$2 AND status='active'
        AND start_date <= $4 AND end_date >= $3`, [task.id, worker_id, start, end]);
  if (dup.rows.length) throw unprocessable('Nhân sự đã được phân bổ vào task này trong khoảng thời gian trên');
  const [av] = await workerAvailability(c, { start, end, workerIds: [worker_id] });
  if (!av) throw unprocessable('Nhân sự không tồn tại hoặc đã ngừng hoạt động');
  const remainingToAssign = Number(task.effort_hours) - (await assignedHours(c, task.id));
  if (remainingToAssign <= 0) throw unprocessable('Task đã được phân bổ đủ effort');
  const h = hours ?? Math.min(remainingToAssign, booking_type === 'hard' ? av.available_for_hard : av.available_hours);
  if (h <= 0) throw unprocessable(`Nhân sự ${av.full_name} không còn thời gian trống trong khoảng ${start} - ${end}`);
  if (h > remainingToAssign + 1e-9) throw unprocessable(`Số giờ phân bổ (${h}) vượt effort còn lại của task (${round2(remainingToAssign)})`);
  const warnings = [];
  if (booking_type === 'hard' && h > av.available_for_hard + 1e-9) {
    throw unprocessable(`Hard book vượt năng lực: ${av.full_name} chỉ còn ${av.available_for_hard} giờ trống (đã hard book ${av.hard_booked}/${av.capacity_hours})`);
  }
  if (booking_type === 'soft' && h > av.available_hours + 1e-9) {
    warnings.push(`Soft book vượt thời gian trống của ${av.full_name} (${av.available_hours} giờ)`);
  }
  const { rows } = await c.query(
    `INSERT INTO resource_assignment(task_id, worker_id, booking_type, start_date, end_date, hours, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [task.id, worker_id, booking_type, start, end, round2(h), userId]);
  return { ...rows[0], warnings };
}

r.get('/tasks/:id/assignments', async (req, res) => {
  const { rows } = await query(
    `SELECT a.*, w.full_name, w.code AS worker_code FROM resource_assignment a JOIN worker w ON w.id = a.worker_id
      WHERE a.task_id = $1 ORDER BY a.status, a.id`, [req.params.id]);
  res.json(rows);
});

r.get('/projects/:id/assignments', async (req, res) => {
  const { rows } = await query(
    `SELECT a.*, w.full_name, w.code AS worker_code, t.wbs_code, t.name AS task_name FROM resource_assignment a
       JOIN worker w ON w.id = a.worker_id JOIN wbs_task t ON t.id = a.task_id
      WHERE t.project_id = $1 AND a.status = 'active' ORDER BY t.sort_order, a.id`, [req.params.id]);
  res.json(rows);
});

const assignSchema = z.object({
  worker_id: id,
  booking_type: z.enum(['soft', 'hard']).default('soft'),
  hours: z.coerce.number().positive('Số giờ phải > 0').optional(),
  start_date: dateStr.optional(),
  end_date: dateStr.optional(),
});

r.post('/tasks/:id/assignments', canManage, async (req, res) => {
  const b = parse(assignSchema, req.body);
  const out = await tx(async (c) => assignWorker(c, await loadLeafTask(c, req.params.id), b, req.user.id));
  res.status(201).json(out);
});

// Tự động phân bổ: chọn nhân sự có nhiều giờ trống nhất cho tới khi đủ effort / số nguồn lực
r.post('/tasks/:id/assign-auto', canManage, async (req, res) => {
  const b = parse(z.object({
    booking_type: z.enum(['soft', 'hard']).default('soft'),
    department: z.string().optional(), legal_entity: z.string().optional(),
  }), req.body);
  const out = await tx(async (c) => {
    const task = await loadLeafTask(c, req.params.id);
    let remaining = Number(task.effort_hours) - (await assignedHours(c, task.id));
    if (remaining <= 0) throw unprocessable('Task đã được phân bổ đủ effort');
    const already = new Set((await c.query(`SELECT worker_id FROM resource_assignment WHERE task_id=$1 AND status='active'`, [task.id])).rows.map((x) => x.worker_id));
    const slots = Math.max(1, Math.ceil(Number(task.num_resources))) - already.size;
    if (slots <= 0) throw unprocessable('Task đã đủ số nguồn lực');
    const cands = (await workerAvailability(c, { start: task.start_date, end: task.finish_date, department: b.department, legalEntity: b.legal_entity }))
      .filter((w) => !already.has(w.worker_id))
      .map((w) => ({ ...w, free: b.booking_type === 'hard' ? Math.min(w.available_for_hard, w.available_hours) : w.available_hours }))
      .filter((w) => w.free > 0)
      .sort((a, x) => x.free - a.free || a.hourly_cost - x.hourly_cost);
    const created = [];
    for (const w of cands.slice(0, slots)) {
      if (remaining <= 0) break;
      const perSlot = remaining / (slots - created.length);
      const h = round2(Math.min(w.free, perSlot));
      if (h <= 0) continue;
      created.push(await assignWorker(c, task, { worker_id: w.worker_id, booking_type: b.booking_type, hours: h }, req.user.id));
      remaining -= h;
    }
    if (!created.length) throw unprocessable('Không tìm được nhân sự còn thời gian trống phù hợp');
    return { assignments: created, unassigned_hours: round2(Math.max(0, remaining)) };
  });
  res.status(201).json(out);
});

r.post('/assignments/:id/cancel', canManage, async (req, res) => {
  const out = await tx(async (c) => {
    const { rows } = await c.query('SELECT a.*, t.project_id FROM resource_assignment a JOIN wbs_task t ON t.id=a.task_id WHERE a.id = $1 FOR UPDATE OF a', [req.params.id]);
    if (!rows.length) throw notFound('Phân bổ');
    if (rows[0].status === 'cancelled') throw unprocessable('Phân bổ đã bị hủy trước đó');
    await assertProjectOpen(c, rows[0].project_id);
    return (await c.query(`UPDATE resource_assignment SET status='cancelled' WHERE id=$1 RETURNING *`, [rows[0].id])).rows[0];
  });
  res.json(out);
});

// Chuyển soft book -> hard book (xác nhận phân bổ)
r.post('/assignments/:id/harden', canManage, async (req, res) => {
  const out = await tx(async (c) => {
    const { rows } = await c.query('SELECT * FROM resource_assignment WHERE id = $1 FOR UPDATE', [req.params.id]);
    if (!rows.length) throw notFound('Phân bổ');
    const a = rows[0];
    if (a.status !== 'active' || a.booking_type !== 'soft') throw unprocessable('Chỉ chuyển được phân bổ soft book đang hiệu lực');
    const [av] = await workerAvailability(c, { start: a.start_date, end: a.end_date, workerIds: [a.worker_id], excludeAssignmentId: a.id });
    if (Number(a.hours) > av.available_for_hard + 1e-9) {
      throw unprocessable(`Hard book vượt năng lực: ${av.full_name} chỉ còn ${av.available_for_hard} giờ trống`);
    }
    return (await c.query(`UPDATE resource_assignment SET booking_type='hard' WHERE id=$1 RETURNING *`, [a.id])).rows[0];
  });
  res.json(out);
});

export default r;
