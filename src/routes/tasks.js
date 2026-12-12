import { Router } from 'express';
import { query, tx } from '../db.js';
import { canManage, canUpdateProgress } from '../lib/auth.js';
import { parse, z, dateStr, id } from '../lib/validate.js';
import { notFound, unprocessable } from '../lib/errors.js';
import { nextNumber } from '../lib/sequence.js';
import { logHistory } from '../lib/history.js';
import { computeWbsCodes, rollup, schedulingErrors, wouldCreateCycle, descendantIds } from '../lib/wbs.js';
import { workdaysBetween, defaultEffort } from '../lib/workdays.js';
import { assertProjectOpen, getProject } from './projects.js';

const r = Router();

/** Đánh lại mã WBS và tổng hợp số liệu task cha cho toàn dự án. */
export async function recalcProject(c, projectId) {
  const tasks = (await c.query('SELECT * FROM wbs_task WHERE project_id = $1', [projectId])).rows;
  const codes = computeWbsCodes(tasks);
  for (const t of tasks) {
    const x = codes.get(t.id);
    if (x.wbs_code !== t.wbs_code || x.sort_order !== t.sort_order) {
      await c.query('UPDATE wbs_task SET wbs_code = $2, sort_order = $3 WHERE id = $1', [t.id, x.wbs_code, x.sort_order]);
    }
  }
  const roll = rollup(tasks);
  for (const [tid, v] of roll) {
    await c.query(
      `UPDATE wbs_task SET start_date=$2, finish_date=$3, effort_hours=$4, duration_days=$5, percent_complete=$6,
              remaining_effort=$7, status=$8, updated_at=now() WHERE id=$1`,
      [tid, v.start_date, v.finish_date, v.effort_hours, v.duration_days, v.percent_complete, v.remaining_effort, v.status]
    );
  }
}

async function getTask(c, tid, forUpdate = false) {
  const { rows } = await c.query(`SELECT * FROM wbs_task WHERE id = $1 ${forUpdate ? 'FOR UPDATE' : ''}`, [tid]);
  if (!rows.length) throw notFound('Task');
  return rows[0];
}

async function isParent(c, tid) {
  const { rows } = await c.query('SELECT 1 FROM wbs_task WHERE parent_id = $1 LIMIT 1', [tid]);
  return rows.length > 0;
}

export async function listTasks(db, projectId) {
  const tasks = (await db.query(
    `SELECT t.*, cc.name AS category_name,
            EXISTS (SELECT 1 FROM wbs_task k WHERE k.parent_id = t.id) AS is_parent,
            COALESCE((SELECT string_agg(p.wbs_code, ', ' ORDER BY p.sort_order) FROM task_dependency d
                        JOIN wbs_task p ON p.id = d.predecessor_id WHERE d.task_id = t.id), '') AS predecessors,
            COALESCE((SELECT array_agg(d.predecessor_id) FROM task_dependency d WHERE d.task_id = t.id), '{}') AS predecessor_ids,
            (SELECT count(*) FROM quality_issue qi WHERE qi.task_id = t.id AND qi.status = 'open') AS open_issues,
            COALESCE((SELECT SUM(hours) FROM resource_assignment a WHERE a.task_id = t.id AND a.status='active' AND a.booking_type='hard'),0) AS hard_booked,
            COALESCE((SELECT SUM(hours) FROM resource_assignment a WHERE a.task_id = t.id AND a.status='active' AND a.booking_type='soft'),0) AS soft_booked
       FROM wbs_task t LEFT JOIN cost_category cc ON cc.code = t.category
      WHERE t.project_id = $1 ORDER BY t.sort_order`, [projectId])).rows;
  return tasks;
}

r.get('/projects/:id/tasks', async (req, res) => {
  const project = await getProject({ query }, req.params.id);
  const tasks = await listTasks({ query }, project.id);
  const deps = (await query(
    'SELECT d.* FROM task_dependency d JOIN wbs_task t ON t.id = d.task_id WHERE t.project_id = $1', [project.id])).rows;
  res.json({ project, tasks, scheduling_errors: schedulingErrors(tasks, deps, project) });
});

const taskSchema = z.object({
  name: z.string().trim().min(1).max(300),
  parent_id: id.optional().nullable(),
  category: z.string().optional().nullable(),
  start_date: dateStr,
  finish_date: dateStr,
  num_resources: z.coerce.number().min(0).max(1000).default(1),
  effort_hours: z.coerce.number().min(0).optional().nullable(),
  predecessor_ids: z.array(id).default([]),
}).refine((b) => b.finish_date >= b.start_date, { message: 'Ngày kết thúc phải >= ngày bắt đầu', path: ['finish_date'] });

async function setPredecessors(c, task, predecessorIds) {
  const unique = [...new Set(predecessorIds)];
  if (unique.length) {
    const { rows } = await c.query('SELECT id FROM wbs_task WHERE id = ANY($1) AND project_id = $2', [unique, task.project_id]);
    if (rows.length !== unique.length) throw unprocessable('Task tiền nhiệm không tồn tại hoặc thuộc dự án khác');
  }
  const all = (await c.query(
    `SELECT d.task_id, d.predecessor_id FROM task_dependency d JOIN wbs_task t ON t.id = d.task_id
      WHERE t.project_id = $1 AND d.task_id <> $2`, [task.project_id, task.id])).rows;
  const tasks = (await c.query('SELECT id, parent_id FROM wbs_task WHERE project_id = $1', [task.project_id])).rows;
  const desc = descendantIds(tasks, task.id);
  for (const pid of unique) {
    if (pid === task.id) throw unprocessable('Task không thể phụ thuộc chính nó');
    if (desc.has(pid)) throw unprocessable('Task không thể phụ thuộc task con của nó');
    if (wouldCreateCycle(all, task.id, pid)) throw unprocessable('Quan hệ phụ thuộc tạo vòng lặp');
    all.push({ task_id: task.id, predecessor_id: pid });
  }
  await c.query('DELETE FROM task_dependency WHERE task_id = $1', [task.id]);
  for (const pid of unique) {
    await c.query('INSERT INTO task_dependency(task_id, predecessor_id) VALUES ($1,$2)', [task.id, pid]);
  }
}

r.post('/projects/:id/tasks', canManage, async (req, res) => {
  const b = parse(taskSchema, req.body);
  const out = await tx(async (c) => {
    const project = await assertProjectOpen(c, req.params.id);
    if (b.start_date < project.start_date) throw unprocessable(`Ngày bắt đầu task không được trước ngày bắt đầu dự án (${project.start_date})`);
    if (b.parent_id) {
      const parent = await getTask(c, b.parent_id);
      if (parent.project_id !== project.id) throw unprocessable('Task cha thuộc dự án khác');
    }
    const { rows: [{ n }] } = await c.query(
      'SELECT COALESCE(MAX(sort_order),0) + 1 AS n FROM wbs_task WHERE project_id = $1', [project.id]);
    const act = await nextNumber(c, 'activity');
    const duration = workdaysBetween(b.start_date, b.finish_date);
    const effort = b.effort_hours ?? defaultEffort(b.start_date, b.finish_date, b.num_resources);
    const { rows } = await c.query(
      `INSERT INTO wbs_task(project_id, parent_id, wbs_code, sort_order, activity_number, name, category, start_date,
                            finish_date, duration_days, effort_hours, num_resources, remaining_effort)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$11) RETURNING *`,
      [project.id, b.parent_id ?? null, `tmp-${act}`, n * 1000, act, b.name, b.category ?? null, b.start_date,
       b.finish_date, duration, effort, b.num_resources]
    );
    await setPredecessors(c, rows[0], b.predecessor_ids);
    await recalcProject(c, project.id);
    return getTask(c, rows[0].id);
  });
  res.status(201).json(out);
});

r.put('/tasks/:id', canManage, async (req, res) => {
  const out = await tx(async (c) => {
    const t = await getTask(c, req.params.id, true);
    const project = await assertProjectOpen(c, t.project_id);
    const b = parse(taskSchema, {
      name: t.name, category: t.category, start_date: t.start_date, finish_date: t.finish_date,
      num_resources: t.num_resources, parent_id: t.parent_id, ...req.body,
      predecessor_ids: req.body?.predecessor_ids ?? [],
    });
    if (b.start_date < project.start_date) throw unprocessable(`Ngày bắt đầu task không được trước ngày bắt đầu dự án (${project.start_date})`);
    const parent = await isParent(c, t.id);
    const datesChanged = b.start_date !== t.start_date || b.finish_date !== t.finish_date || b.num_resources !== Number(t.num_resources);
    const effort = b.effort_hours ?? (datesChanged ? defaultEffort(b.start_date, b.finish_date, b.num_resources) : Number(t.effort_hours));
    await c.query(
      `UPDATE wbs_task SET name=$2, category=$3, start_date=$4, finish_date=$5, duration_days=$6, effort_hours=$7,
              num_resources=$8, remaining_effort = CASE WHEN status='completed' THEN 0
                ELSE GREATEST(0, ROUND($7 * (100 - percent_complete) / 100, 2)) END, updated_at=now() WHERE id=$1`,
      [t.id, b.name, b.category ?? null, b.start_date, b.finish_date, workdaysBetween(b.start_date, b.finish_date),
       parent ? t.effort_hours : effort, b.num_resources]
    );
    if (req.body && 'predecessor_ids' in req.body) await setPredecessors(c, t, b.predecessor_ids);
    await recalcProject(c, t.project_id);
    return getTask(c, t.id);
  });
  res.json(out);
});

r.delete('/tasks/:id', canManage, async (req, res) => {
  await tx(async (c) => {
    const t = await getTask(c, req.params.id, true);
    await assertProjectOpen(c, t.project_id);
    const { rows: [x] } = await c.query(
      `SELECT (SELECT count(*) FROM project_transaction WHERE task_id = ANY($1)) AS trans,
              (SELECT count(*) FROM resource_assignment WHERE task_id = ANY($1) AND status='active' AND booking_type='hard') AS hard`,
      [[t.id, ...descendantIds((await c.query('SELECT id, parent_id FROM wbs_task WHERE project_id=$1', [t.project_id])).rows, t.id)]]);
    if (x.trans > 0) throw unprocessable('Không thể xóa task đã phát sinh giao dịch chi phí');
    if (x.hard > 0) throw unprocessable('Không thể xóa task đã hard book nhân sự, hãy hủy phân bổ trước');
    await c.query('DELETE FROM wbs_task WHERE id = $1', [t.id]);
    await recalcProject(c, t.project_id);
  });
  res.status(204).end();
});

// Indent: task trở thành con của task anh liền trước. Outdent: lên một cấp.
r.post('/tasks/:id/indent', canManage, async (req, res) => {
  const out = await tx(async (c) => {
    const t = await getTask(c, req.params.id, true);
    await assertProjectOpen(c, t.project_id);
    const { rows } = await c.query(
      `SELECT * FROM wbs_task WHERE project_id = $1 AND parent_id IS NOT DISTINCT FROM $2 AND sort_order < $3
        ORDER BY sort_order DESC LIMIT 1`, [t.project_id, t.parent_id, t.sort_order]);
    if (!rows.length) throw unprocessable('Không có task phía trên cùng cấp để thụt lề');
    const newParent = rows[0];
    const { rows: [{ dep }] } = await c.query(
      `SELECT count(*) AS dep FROM task_dependency WHERE (task_id=$1 AND predecessor_id=$2) OR (task_id=$2 AND predecessor_id=$1)`,
      [t.id, newParent.id]);
    if (dep > 0) throw unprocessable('Task cha mới đang có quan hệ phụ thuộc với task này');
    const hasAssign = await c.query(`SELECT 1 FROM resource_assignment WHERE task_id=$1 AND status='active' LIMIT 1`, [newParent.id]);
    if (hasAssign.rows.length) throw unprocessable('Task cha mới đã được phân bổ nhân sự, không thể có task con');
    const { rows: [{ mx }] } = await c.query('SELECT COALESCE(MAX(sort_order), $2) AS mx FROM wbs_task WHERE parent_id = $1', [newParent.id, newParent.sort_order]);
    await c.query('UPDATE wbs_task SET parent_id = $2, sort_order = $3 WHERE id = $1', [t.id, newParent.id, Number(mx) + 0.5]);
    await recalcProject(c, t.project_id);
    return getTask(c, t.id);
  });
  res.json(out);
});

r.post('/tasks/:id/outdent', canManage, async (req, res) => {
  const out = await tx(async (c) => {
    const t = await getTask(c, req.params.id, true);
    await assertProjectOpen(c, t.project_id);
    if (!t.parent_id) throw unprocessable('Task đã ở cấp cao nhất');
    const parent = await getTask(c, t.parent_id);
    // đặt ngay sau task cha (và sau toàn bộ con của cha)
    const { rows: [{ mx }] } = await c.query(
      `WITH RECURSIVE sub AS (SELECT id, sort_order FROM wbs_task WHERE id = $1
         UNION ALL SELECT w.id, w.sort_order FROM wbs_task w JOIN sub ON w.parent_id = sub.id)
       SELECT MAX(sort_order) AS mx FROM sub`, [parent.id]);
    await c.query('UPDATE wbs_task SET parent_id = $2, sort_order = $3 WHERE id = $1', [t.id, parent.parent_id, Number(mx) + 0.5]);
    await recalcProject(c, t.project_id);
    return getTask(c, t.id);
  });
  res.json(out);
});

// ---------------- Tiến độ & chất lượng ----------------
const progressSchema = z.object({
  status: z.enum(['not_started', 'in_process', 'completed', 'delayed', 'on_hold']),
  percent_complete: z.coerce.number().min(0, '% hoàn thành từ 0-100').max(100, '% hoàn thành từ 0-100'),
  actual_start: dateStr.optional().nullable(),
  actual_finish: dateStr.optional().nullable(),
  remaining_effort: z.coerce.number().min(0).optional().nullable(),
  inspection_result: z.enum(['pending', 'accepted', 'rejected', 'rework']).optional(),
  quality_note: z.string().max(4000).optional().nullable(),
  note: z.string().max(4000).optional().nullable(),
});

export async function updateProgress(c, taskId, input, userId) {
  const b = parse(progressSchema, input);
  const t = await getTask(c, taskId, true);
  const project = await assertProjectOpen(c, t.project_id);
  if (await isParent(c, t.id)) throw unprocessable('Task tổng hợp được tính tự động từ task con, hãy cập nhật task con');
  let { status, percent_complete: pct } = b;
  if (pct === 100 && status !== 'completed') status = 'completed';
  if (status === 'completed' && pct !== 100) throw unprocessable('Task hoàn thành phải có % hoàn thành = 100');
  if (status === 'not_started' && pct > 0) throw unprocessable('Task chưa bắt đầu thì % hoàn thành phải = 0');
  const today = new Date().toISOString().slice(0, 10);
  const actualStart = b.actual_start ?? t.actual_start ?? (pct > 0 ? today : null);
  let actualFinish = b.actual_finish ?? null;
  if (status === 'completed') actualFinish = actualFinish ?? t.actual_finish ?? today;
  else actualFinish = null;
  if (actualStart && actualFinish && actualFinish < actualStart) throw unprocessable('Ngày hoàn thành thực tế phải sau ngày bắt đầu thực tế');
  const inspection = b.inspection_result ?? t.inspection_result;
  if (inspection === 'accepted') {
    if (status !== 'completed') throw unprocessable('Chỉ nghiệm thu đạt (accepted) khi task đã hoàn thành');
    const { rows: [{ n }] } = await c.query(`SELECT count(*) AS n FROM quality_issue WHERE task_id = $1 AND status = 'open'`, [t.id]);
    if (n > 0) throw unprocessable(`Task còn ${n} lỗi chất lượng chưa khắc phục, chưa thể nghiệm thu đạt`);
  }
  const remaining = status === 'completed' ? 0
    : (b.remaining_effort ?? Math.round(Number(t.effort_hours) * (100 - pct)) / 100);
  await c.query(
    `UPDATE wbs_task SET status=$2, percent_complete=$3, actual_start=$4, actual_finish=$5, remaining_effort=$6,
            inspection_result=$7, quality_note=COALESCE($8, quality_note), updated_at=now() WHERE id=$1`,
    [t.id, status, pct, actualStart, actualFinish, remaining, inspection, b.quality_note ?? null]
  );
  await c.query(
    `INSERT INTO progress_update(task_id, status, percent_complete, remaining_effort, note, user_id) VALUES ($1,$2,$3,$4,$5,$6)`,
    [t.id, status, pct, remaining, b.note ?? b.quality_note ?? null, userId]
  );
  if (project.status === 'created' && pct > 0) {
    await c.query(`UPDATE project SET status = 'in_process' WHERE id = $1`, [project.id]);
    await logHistory(c, { entityType: 'project', entityId: project.id, action: 'status', fromStatus: 'created', toStatus: 'in_process', comment: 'Tự động khi cập nhật tiến độ', userId });
  }
  await recalcProject(c, t.project_id);
  return getTask(c, t.id);
}

r.post('/tasks/:id/progress', canUpdateProgress, async (req, res) => {
  res.json(await tx((c) => updateProgress(c, req.params.id, req.body, req.user.id)));
});

r.post('/tasks/:id/complete', canUpdateProgress, async (req, res) => {
  res.json(await tx((c) => updateProgress(c, req.params.id, { status: 'completed', percent_complete: 100, ...req.body }, req.user.id)));
});

r.get('/tasks/:id/progress', async (req, res) => {
  const { rows } = await query(
    `SELECT p.*, u.username FROM progress_update p LEFT JOIN app_user u ON u.id = p.user_id
      WHERE task_id = $1 ORDER BY p.id DESC`, [req.params.id]);
  res.json(rows);
});

r.get('/tasks/:id/issues', async (req, res) => {
  res.json((await query('SELECT * FROM quality_issue WHERE task_id = $1 ORDER BY id', [req.params.id])).rows);
});

r.get('/projects/:id/issues', async (req, res) => {
  res.json((await query(
    `SELECT qi.*, t.wbs_code, t.name AS task_name FROM quality_issue qi JOIN wbs_task t ON t.id = qi.task_id
      WHERE t.project_id = $1 ORDER BY qi.status, qi.id`, [req.params.id])).rows);
});

r.post('/tasks/:id/issues', canUpdateProgress, async (req, res) => {
  const b = parse(z.object({
    title: z.string().trim().min(1).max(300),
    severity: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
    due_date: dateStr.optional().nullable(),
  }), req.body);
  const out = await tx(async (c) => {
    const t = await getTask(c, req.params.id, true);
    await assertProjectOpen(c, t.project_id);
    const { rows } = await c.query(
      'INSERT INTO quality_issue(task_id, title, severity, due_date, created_by) VALUES ($1,$2,$3,$4,$5) RETURNING *',
      [t.id, b.title, b.severity, b.due_date ?? null, req.user.id]);
    // Phát sinh lỗi => task chuyển sang trạng thái nghiệm thu "rework" nếu đã accepted / pending
    if (t.inspection_result === 'accepted' || t.inspection_result === 'pending') {
      await c.query(`UPDATE wbs_task SET inspection_result = 'rework' WHERE id = $1`, [t.id]);
    }
    return rows[0];
  });
  res.status(201).json(out);
});

r.post('/issues/:id/resolve', canUpdateProgress, async (req, res) => {
  const { rows } = await query(
    `UPDATE quality_issue SET status = 'resolved', resolved_at = now() WHERE id = $1 AND status = 'open' RETURNING *`, [req.params.id]);
  if (!rows.length) {
    const exists = await query('SELECT 1 FROM quality_issue WHERE id = $1', [req.params.id]);
    if (!exists.rows.length) throw notFound('Lỗi chất lượng');
    throw unprocessable('Lỗi chất lượng đã được khắc phục trước đó');
  }
  res.json(rows[0]);
});

export default r;
