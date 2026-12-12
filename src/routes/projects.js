import { Router } from 'express';
import { query, tx } from '../db.js';
import { canManage } from '../lib/auth.js';
import { parse, z, dateStr, id } from '../lib/validate.js';
import { notFound, unprocessable } from '../lib/errors.js';
import { nextNumber, formatSubprojectCode } from '../lib/sequence.js';
import { logHistory, getHistory } from '../lib/history.js';
import { projectPercentComplete } from '../lib/wbs.js';

const r = Router();

const SELECT = `
  SELECT p.*, pp.code AS parent_code, pc.code AS contract_code, c.account AS customer_account,
         c.name AS customer_name, w.full_name AS manager_name, q.code AS quotation_code
    FROM project p
    LEFT JOIN project pp ON pp.id = p.parent_id
    LEFT JOIN project_contract pc ON pc.id = p.contract_id
    LEFT JOIN customer c ON c.id = p.customer_id
    LEFT JOIN worker w ON w.id = p.manager_id
    LEFT JOIN quotation q ON q.id = p.quotation_id`;

export async function getProject(db, pid, { forUpdate = false } = {}) {
  const { rows } = await db.query(`SELECT * FROM project WHERE id = $1 ${forUpdate ? 'FOR UPDATE' : ''}`, [pid]);
  if (!rows.length) throw notFound('Dự án');
  return rows[0];
}

/** Chặn thay đổi nghiệp vụ trên dự án đã đóng. */
export async function assertProjectOpen(db, pid) {
  const p = await getProject(db, pid);
  if (p.status === 'closed') throw unprocessable(`Dự án ${p.code} đã đóng, không được cập nhật`);
  return p;
}

const projectSchema = z.object({
  name: z.string().trim().min(1).max(300),
  project_type: z.enum(['fixed_price', 'time_material', 'investment', 'internal']),
  project_group: z.enum(['TM', 'NB']),
  code: z.string().trim().max(40).optional().nullable(),
  legal_entity: z.string().default('tlc'),
  is_header: z.boolean().default(false),
  subproject_format: z.string().regex(/#+/, 'Định dạng phải chứa ký tự #').max(10).default('-##'),
  contract_id: id.optional().nullable(),
  customer_id: id.optional().nullable(),
  quotation_id: id.optional().nullable(),
  manager_id: id.optional().nullable(),
  department: z.string().optional().nullable(),
  location: z.string().max(300).optional().nullable(),
  start_date: dateStr,
  end_date: dateStr.optional().nullable(),
  budget_control: z.enum(['off', 'warn', 'block']).default('warn'),
  budget_auto_approve: z.boolean().default(false),
}).refine((b) => !b.end_date || b.end_date >= b.start_date, { message: 'Ngày kết thúc phải sau ngày bắt đầu', path: ['end_date'] });

/** Tạo dự án (dùng chung cho API và chuyển đổi từ hồ sơ thầu). */
export async function createProject(c, input, userId, parent = null) {
  const b = parse(projectSchema, input);
  if (b.project_group === 'TM' && !b.customer_id && !parent) {
    throw unprocessable('Dự án thương mại (TM) phải có khách hàng');
  }
  let code = b.code;
  if (parent) {
    const { rows: [{ n }] } = await c.query('SELECT count(*) + 1 AS n FROM project WHERE parent_id = $1', [parent.id]);
    code = formatSubprojectCode(parent.code, parent.subproject_format, n);
  } else if (!code) {
    code = await nextNumber(c, b.project_group === 'TM' ? 'project_tm' : 'project_nb', { table: 'project', column: 'code' });
  }
  if (b.contract_id) {
    const ct = (await c.query('SELECT * FROM project_contract WHERE id = $1', [b.contract_id])).rows[0];
    if (!ct) throw unprocessable('Hợp đồng không tồn tại');
    if (b.customer_id && ct.customer_id !== b.customer_id) throw unprocessable('Khách hàng của dự án phải trùng với khách hàng trên hợp đồng');
    b.customer_id = b.customer_id ?? ct.customer_id;
  }
  const { rows } = await c.query(
    `INSERT INTO project(code, name, project_type, project_group, legal_entity, parent_id, is_header, subproject_format,
                         contract_id, customer_id, quotation_id, manager_id, department, location, start_date, end_date,
                         budget_control, budget_auto_approve, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) RETURNING *`,
    [code, b.name, b.project_type, b.project_group, b.legal_entity, parent?.id ?? null, b.is_header, b.subproject_format,
     b.contract_id ?? null, b.customer_id ?? null, b.quotation_id ?? null, b.manager_id ?? null, b.department ?? null,
     b.location ?? null, b.start_date, b.end_date ?? null, b.budget_control, b.budget_auto_approve, userId]
  );
  await logHistory(c, { entityType: 'project', entityId: rows[0].id, action: 'create', toStatus: 'created', userId });
  return rows[0];
}

r.get('/', async (req, res) => {
  const params = [];
  const where = [];
  if (req.query.status) { params.push(req.query.status); where.push(`p.status = $${params.length}`); }
  if (req.query.q) { params.push(`%${req.query.q}%`); where.push(`(p.code ILIKE $${params.length} OR p.name ILIKE $${params.length})`); }
  const { rows } = await query(`${SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY p.code`, params);
  res.json(rows);
});

r.get('/:id', async (req, res) => {
  const { rows } = await query(`${SELECT} WHERE p.id = $1`, [req.params.id]);
  if (!rows.length) throw notFound('Dự án');
  const p = rows[0];
  const tasks = (await query('SELECT id, parent_id, effort_hours, percent_complete, status FROM wbs_task WHERE project_id = $1', [p.id])).rows;
  const sub = (await query(`${SELECT} WHERE p.parent_id = $1 ORDER BY p.code`, [p.id])).rows;
  const money = (await query(
    `SELECT
       COALESCE((SELECT SUM(quantity*cost_price) FROM project_forecast WHERE project_id=$1 AND transaction_type<>'on_account'),0) AS forecast_cost,
       COALESCE((SELECT SUM(sales_price) FROM project_forecast WHERE project_id=$1 AND transaction_type='on_account'),0) AS forecast_revenue,
       COALESCE((SELECT SUM(amount) FROM project_transaction WHERE project_id=$1 AND transaction_type<>'revenue'),0) AS actual_cost,
       COALESCE((SELECT SUM(amount) FROM project_transaction WHERE project_id=$1 AND transaction_type='revenue'),0) AS actual_revenue,
       COALESCE((SELECT SUM(bl.original_amount + bl.approved_revisions) FROM budget_line bl JOIN project_budget b ON b.id=bl.budget_id
                  WHERE b.project_id=$1 AND b.status='approved' AND bl.transaction_type<>'revenue'),0) AS approved_budget`, [p.id])).rows[0];
  res.json({ ...p, ...money, percent_complete: projectPercentComplete(tasks), task_count: tasks.length,
             subprojects: sub, history: await getHistory({ query }, 'project', p.id) });
});

r.post('/', canManage, async (req, res) => {
  const p = await tx((c) => createProject(c, req.body, req.user.id));
  res.status(201).json(p);
});

r.put('/:id', canManage, async (req, res) => {
  const out = await tx(async (c) => {
    const cur = await getProject(c, req.params.id, { forUpdate: true });
    if (cur.status === 'closed') throw unprocessable('Dự án đã đóng, không được sửa');
    const merged = { ...cur, ...req.body };
    for (const k of Object.keys(merged)) if (merged[k] === null && !(k in req.body)) delete merged[k];
    const b = parse(projectSchema, merged);
    const { rows } = await c.query(
      `UPDATE project SET name=$2, project_type=$3, is_header=$4, subproject_format=$5, contract_id=$6, customer_id=$7,
              manager_id=$8, department=$9, location=$10, start_date=$11, end_date=$12, budget_control=$13,
              budget_auto_approve=$14 WHERE id=$1 RETURNING *`,
      [cur.id, b.name, b.project_type, b.is_header, b.subproject_format, b.contract_id ?? null, b.customer_id ?? null,
       b.manager_id ?? null, b.department ?? null, b.location ?? null, b.start_date, b.end_date ?? null,
       b.budget_control, b.budget_auto_approve]
    );
    return rows[0];
  });
  res.json(out);
});

// Tạo dự án phụ: mã = mã cha + định dạng (-##)
r.post('/:id/subprojects', canManage, async (req, res) => {
  const out = await tx(async (c) => {
    const parent = await getProject(c, req.params.id, { forUpdate: true });
    if (parent.status === 'closed') throw unprocessable('Không thể tạo dự án phụ cho dự án đã đóng');
    const input = {
      project_type: parent.project_type, project_group: parent.project_group, legal_entity: parent.legal_entity,
      contract_id: parent.contract_id, customer_id: parent.customer_id, start_date: parent.start_date,
      end_date: parent.end_date, budget_control: parent.budget_control, ...req.body,
    };
    for (const k of Object.keys(input)) if (input[k] === null) delete input[k];
    const p = await createProject(c, input, req.user.id, parent);
    if (!parent.is_header) await c.query('UPDATE project SET is_header = TRUE WHERE id = $1', [parent.id]);
    return p;
  });
  res.status(201).json(out);
});

// Sao chép dự án (kèm WBS và quan hệ phụ thuộc)
r.post('/:id/copy', canManage, async (req, res) => {
  const b = parse(z.object({ name: z.string().trim().min(1).max(300), start_date: dateStr.optional() }), req.body);
  const out = await tx(async (c) => {
    const src = await getProject(c, req.params.id);
    const p = await createProject(c, {
      name: b.name, project_type: src.project_type, project_group: src.project_group, legal_entity: src.legal_entity,
      subproject_format: src.subproject_format, customer_id: src.customer_id, manager_id: src.manager_id,
      department: src.department, location: src.location, start_date: b.start_date ?? src.start_date,
      end_date: b.start_date ? null : src.end_date, budget_control: src.budget_control,
    }, req.user.id);
    const shift = b.start_date ? `(DATE '${b.start_date}' - DATE '${src.start_date}')` : '0';
    const tasks = (await c.query('SELECT * FROM wbs_task WHERE project_id = $1 ORDER BY sort_order', [src.id])).rows;
    const map = new Map();
    for (const t of tasks) {
      const act = await nextNumber(c, 'activity');
      const { rows } = await c.query(
        `INSERT INTO wbs_task(project_id, parent_id, wbs_code, sort_order, activity_number, name, category, start_date,
                              finish_date, duration_days, effort_hours, num_resources, remaining_effort)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::date + ${shift},$9::date + ${shift},$10,$11,$12,$11) RETURNING id`,
        [p.id, t.parent_id ? map.get(t.parent_id) : null, t.wbs_code, t.sort_order, act, t.name, t.category,
         t.start_date, t.finish_date, t.duration_days, t.effort_hours, t.num_resources]
      );
      map.set(t.id, rows[0].id);
    }
    await c.query(
      `INSERT INTO task_dependency(task_id, predecessor_id, dep_type)
       SELECT m1.new_id, m2.new_id, d.dep_type FROM task_dependency d
         JOIN unnest($1::int[], $2::int[]) AS m1(old_id, new_id) ON m1.old_id = d.task_id
         JOIN unnest($1::int[], $2::int[]) AS m2(old_id, new_id) ON m2.old_id = d.predecessor_id`,
      [[...map.keys()], [...map.values()]]
    );
    await logHistory(c, { entityType: 'project', entityId: p.id, action: 'copy', comment: `Sao chép từ ${src.code}`, userId: req.user.id });
    return p;
  });
  res.status(201).json(out);
});

r.delete('/:id', canManage, async (req, res) => {
  await tx(async (c) => {
    const p = await getProject(c, req.params.id, { forUpdate: true });
    const { rows: [x] } = await c.query(
      `SELECT (SELECT count(*) FROM project WHERE parent_id=$1) AS subs,
              (SELECT count(*) FROM project_transaction WHERE project_id=$1) AS trans,
              (SELECT count(*) FROM project_budget WHERE project_id=$1 AND status='approved') AS budgets`, [p.id]);
    if (x.subs > 0) throw unprocessable('Không thể xóa dự án đang có dự án phụ');
    if (x.trans > 0) throw unprocessable('Không thể xóa dự án đã phát sinh giao dịch');
    if (x.budgets > 0) throw unprocessable('Không thể xóa dự án đã duyệt ngân sách');
    await c.query('UPDATE quotation SET project_id = NULL WHERE project_id = $1', [p.id]);
    await c.query('DELETE FROM project WHERE id = $1', [p.id]);
  });
  res.status(204).end();
});

// Chuyển trạng thái dự án: created -> in_process -> finished -> closed
const NEXT = { created: ['in_process'], in_process: ['finished'], finished: ['closed', 'in_process'], closed: [] };

r.post('/:id/status', canManage, async (req, res) => {
  const b = parse(z.object({ status: z.enum(['in_process', 'finished', 'closed']), comment: z.string().optional() }), req.body);
  const out = await tx(async (c) => {
    const p = await getProject(c, req.params.id, { forUpdate: true });
    if (!NEXT[p.status].includes(b.status)) throw unprocessable(`Không thể chuyển dự án từ "${p.status}" sang "${b.status}"`);
    if (b.status === 'finished') {
      const { rows: [{ n }] } = await c.query(
        `SELECT count(*) AS n FROM wbs_task t WHERE t.project_id = $1 AND t.status <> 'completed'
           AND NOT EXISTS (SELECT 1 FROM wbs_task k WHERE k.parent_id = t.id)`, [p.id]);
      if (n > 0) throw unprocessable(`Còn ${n} task chưa hoàn thành`);
    }
    if (b.status === 'closed') {
      const { rows: [x] } = await c.query(
        `SELECT (SELECT count(*) FROM quality_issue qi JOIN wbs_task t ON t.id=qi.task_id WHERE t.project_id=$1 AND qi.status='open') AS issues,
                (SELECT count(*) FROM project WHERE parent_id=$1 AND status <> 'closed') AS subs,
                (SELECT count(*) FROM budget_revision r JOIN project_budget b ON b.id=r.budget_id
                  WHERE b.project_id=$1 AND r.status IN ('created','submitted')) AS revisions`, [p.id]);
      if (x.issues > 0) throw unprocessable(`Còn ${x.issues} lỗi chất lượng chưa khắc phục`);
      if (x.subs > 0) throw unprocessable('Còn dự án phụ chưa đóng');
      if (x.revisions > 0) throw unprocessable('Còn điều chỉnh ngân sách chưa xử lý');
    }
    const { rows } = await c.query('UPDATE project SET status = $2 WHERE id = $1 RETURNING *', [p.id, b.status]);
    await logHistory(c, { entityType: 'project', entityId: p.id, action: 'status', fromStatus: p.status, toStatus: b.status, comment: b.comment, userId: req.user.id });
    return rows[0];
  });
  res.json(out);
});

export default r;
