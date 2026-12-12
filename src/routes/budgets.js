import { Router } from 'express';
import { query, tx } from '../db.js';
import { canManage, canApprove } from '../lib/auth.js';
import { parse, z, dateStr, id, money } from '../lib/validate.js';
import { notFound, unprocessable } from '../lib/errors.js';
import { nextNumber } from '../lib/sequence.js';
import { logHistory, getHistory } from '../lib/history.js';
import { assertProjectOpen, getProject } from './projects.js';
import { round2 } from '../lib/wbs.js';

const r = Router();

export async function loadBudget(db, where, param) {
  const { rows } = await db.query(
    `SELECT b.*, p.code AS project_code, p.name AS project_name, u.username AS approved_by_username
       FROM project_budget b JOIN project p ON p.id = b.project_id LEFT JOIN app_user u ON u.id = b.approved_by
      WHERE ${where}`, [param]);
  if (!rows.length) return null;
  const b = rows[0];
  const lines = (await db.query(
    `SELECT v.*, t.wbs_code, t.activity_number, cc.name AS category_name FROM v_budget_line v
       LEFT JOIN wbs_task t ON t.id = v.task_id LEFT JOIN cost_category cc ON cc.code = v.category
      WHERE v.budget_id = $1 ORDER BY v.transaction_type = 'revenue', v.transaction_type, v.category`, [b.id])).rows;
  const cost = lines.filter((l) => l.transaction_type !== 'revenue');
  const sum = (arr, k) => round2(arr.reduce((s, l) => s + Number(l[k]), 0));
  const revisions = (await db.query(
    `SELECT r.*, COALESCE((SELECT SUM(revision_amount) FROM budget_revision_line WHERE revision_id = r.id),0) AS total_revision
       FROM budget_revision r WHERE budget_id = $1 ORDER BY r.id DESC`, [b.id])).rows;
  const history = await getHistory(db, 'budget', b.id);
  return {
    ...b, lines, revisions, history,
    totals: {
      original: sum(cost, 'original_amount'), approved_revisions: sum(cost, 'approved_revisions'),
      unapproved_revisions: sum(cost, 'unapproved_revisions'), total_budget: sum(cost, 'total_budget'),
      actual: sum(cost, 'actual_amount'), remaining: round2(sum(cost, 'total_budget') - sum(cost, 'actual_amount')),
      revenue_budget: sum(lines.filter((l) => l.transaction_type === 'revenue'), 'total_budget'),
    },
    latest_action: history[0] ?? null,
  };
}

async function mustBudget(db, bid, forUpdate = false) {
  const { rows } = await db.query(`SELECT * FROM project_budget WHERE id = $1 ${forUpdate ? 'FOR UPDATE' : ''}`, [bid]);
  if (!rows.length) throw notFound('Ngân sách');
  return rows[0];
}

r.get('/projects/:id/budget', async (req, res) => {
  await getProject({ query }, req.params.id);
  const b = await loadBudget({ query }, 'b.project_id = $1', req.params.id);
  if (!b) throw notFound('Ngân sách của dự án');
  res.json(b);
});

r.get('/budgets/:id', async (req, res) => {
  const b = await loadBudget({ query }, 'b.id = $1', req.params.id);
  if (!b) throw notFound('Ngân sách');
  res.json(b);
});

const lineSchema = z.object({
  transaction_type: z.enum(['hour', 'item', 'expense', 'revenue']),
  category: z.string().optional().nullable(),
  task_id: id.optional().nullable(),
  original_amount: money,
});

/** Tổng hợp dự báo của mô hình thành các dòng ngân sách gốc. */
async function importFromForecast(c, budget, model) {
  await c.query('DELETE FROM budget_line WHERE budget_id = $1', [budget.id]);
  const { rowCount } = await c.query(
    `INSERT INTO budget_line(budget_id, transaction_type, category, original_amount)
     SELECT $1, CASE WHEN transaction_type = 'on_account' THEN 'revenue' ELSE transaction_type END,
            CASE WHEN transaction_type = 'on_account' THEN NULL ELSE category END,
            SUM(CASE WHEN transaction_type = 'on_account' THEN sales_price ELSE quantity * cost_price END)
       FROM project_forecast WHERE project_id = $2 AND forecast_model = $3
      GROUP BY 2, 3`, [budget.id, budget.project_id, model]);
  return rowCount;
}

async function validateLines(c, projectId, lines) {
  for (const l of lines) {
    if (l.transaction_type !== 'revenue' && !l.category) throw unprocessable('Dòng ngân sách chi phí phải có nhóm chi phí');
    if (l.category) {
      const cat = (await c.query('SELECT * FROM cost_category WHERE code = $1', [l.category])).rows[0];
      if (!cat) throw unprocessable(`Nhóm chi phí ${l.category} không tồn tại`);
      if (l.transaction_type !== 'revenue' && cat.transaction_type !== l.transaction_type) {
        throw unprocessable(`Nhóm chi phí ${l.category} không thuộc loại ${l.transaction_type}`);
      }
    }
    if (l.task_id) {
      const t = (await c.query('SELECT project_id FROM wbs_task WHERE id = $1', [l.task_id])).rows[0];
      if (!t || t.project_id !== projectId) throw unprocessable('Task không thuộc dự án');
    }
  }
}

r.post('/projects/:id/budget', canManage, async (req, res) => {
  const b = parse(z.object({
    description: z.string().max(300).optional().nullable(),
    original_model: z.string().default('01'),
    remaining_model: z.string().optional().nullable(),
    import_from_forecast: z.boolean().default(true),
    lines: z.array(lineSchema).default([]),
  }), req.body);
  const out = await tx(async (c) => {
    const p = await assertProjectOpen(c, req.params.id);
    const exists = await c.query('SELECT 1 FROM project_budget WHERE project_id = $1', [p.id]);
    if (exists.rows.length) throw unprocessable(`Dự án ${p.code} đã có ngân sách, hãy dùng điều chỉnh ngân sách`);
    const code = await nextNumber(c, 'budget');
    const { rows: [budget] } = await c.query(
      `INSERT INTO project_budget(code, project_id, description, original_model, remaining_model)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [code, p.id, b.description ?? null, b.original_model, b.remaining_model ?? b.original_model]);
    if (b.import_from_forecast) {
      await importFromForecast(c, budget, b.original_model);
    } else {
      await validateLines(c, p.id, b.lines);
      for (const l of b.lines) {
        await c.query(`INSERT INTO budget_line(budget_id, transaction_type, category, task_id, original_amount) VALUES ($1,$2,$3,$4,$5)`,
          [budget.id, l.transaction_type, l.category ?? null, l.task_id ?? null, l.original_amount]);
      }
    }
    await logHistory(c, { entityType: 'budget', entityId: budget.id, action: 'create', toStatus: 'draft', userId: req.user.id });
    return loadBudget(c, 'b.id = $1', budget.id);
  });
  res.status(201).json(out);
});

async function lockDraft(c, bid) {
  const b = await mustBudget(c, bid, true);
  if (!['draft', 'rejected'].includes(b.status)) throw unprocessable(`Ngân sách ở trạng thái "${b.status}" không được sửa`);
  await assertProjectOpen(c, b.project_id);
  return b;
}

r.post('/budgets/:id/import', canManage, async (req, res) => {
  const out = await tx(async (c) => {
    const b = await lockDraft(c, req.params.id);
    await importFromForecast(c, b, req.body?.model ?? b.original_model);
    return loadBudget(c, 'b.id = $1', b.id);
  });
  res.json(out);
});

r.put('/budgets/:id/lines', canManage, async (req, res) => {
  const lines = parse(z.array(lineSchema).min(1, 'Phải có ít nhất 1 dòng'), req.body?.lines);
  const out = await tx(async (c) => {
    const b = await lockDraft(c, req.params.id);
    await validateLines(c, b.project_id, lines);
    await c.query('DELETE FROM budget_line WHERE budget_id = $1', [b.id]);
    for (const l of lines) {
      await c.query(`INSERT INTO budget_line(budget_id, transaction_type, category, task_id, original_amount) VALUES ($1,$2,$3,$4,$5)`,
        [b.id, l.transaction_type, l.category ?? null, l.task_id ?? null, l.original_amount]);
    }
    return loadBudget(c, 'b.id = $1', b.id);
  });
  res.json(out);
});

r.post('/budgets/:id/submit', canManage, async (req, res) => {
  const out = await tx(async (c) => {
    const b = await lockDraft(c, req.params.id);
    const { rows: [{ n, total }] } = await c.query(
      `SELECT count(*) AS n, COALESCE(SUM(original_amount),0) AS total FROM budget_line WHERE budget_id = $1 AND transaction_type <> 'revenue'`, [b.id]);
    if (n === 0 || total <= 0) throw unprocessable('Ngân sách chưa có dòng chi phí, không thể gửi duyệt');
    const p = await getProject(c, b.project_id);
    if (p.budget_auto_approve) {
      await c.query(`UPDATE project_budget SET status='approved', approved_at=now(), approved_by=NULL WHERE id=$1`, [b.id]);
      await logHistory(c, { entityType: 'budget', entityId: b.id, action: 'auto_approve', fromStatus: b.status, toStatus: 'approved', comment: 'Hệ thống tự duyệt', userId: req.user.id });
    } else {
      await c.query(`UPDATE project_budget SET status='submitted' WHERE id=$1`, [b.id]);
      await logHistory(c, { entityType: 'budget', entityId: b.id, action: 'submit', fromStatus: b.status, toStatus: 'submitted', comment: req.body?.comment, userId: req.user.id });
    }
    return loadBudget(c, 'b.id = $1', b.id);
  });
  res.json(out);
});

for (const action of ['approve', 'reject']) {
  r.post(`/budgets/:id/${action}`, canApprove, async (req, res) => {
    const out = await tx(async (c) => {
      const b = await mustBudget(c, req.params.id, true);
      if (b.status !== 'submitted') throw unprocessable(`Chỉ ${action === 'approve' ? 'duyệt' : 'từ chối'} ngân sách đang chờ duyệt`);
      if (action === 'reject' && !req.body?.comment) throw unprocessable('Phải nhập lý do từ chối');
      const to = action === 'approve' ? 'approved' : 'rejected';
      await c.query(
        `UPDATE project_budget SET status=$2::varchar, approved_by=CASE WHEN $2::varchar='approved' THEN $3::int END,
                approved_at=CASE WHEN $2::varchar='approved' THEN now() END WHERE id=$1`, [b.id, to, req.user.id]);
      await logHistory(c, { entityType: 'budget', entityId: b.id, action, fromStatus: 'submitted', toStatus: to, comment: req.body?.comment, userId: req.user.id });
      return loadBudget(c, 'b.id = $1', b.id);
    });
    res.json(out);
  });
}

// ---------------- Điều chỉnh ngân sách (budget revision) ----------------
async function loadRevision(db, rid) {
  const { rows } = await db.query(
    `SELECT r.*, b.code AS budget_code, b.project_id, p.code AS project_code, p.name AS project_name
       FROM budget_revision r JOIN project_budget b ON b.id = r.budget_id JOIN project p ON p.id = b.project_id
      WHERE r.id = $1`, [rid]);
  if (!rows.length) throw notFound('Điều chỉnh ngân sách');
  const rev = rows[0];
  const lines = (await db.query(
    `SELECT l.*, l.previous_amount + l.revision_amount AS new_amount, t.wbs_code FROM budget_revision_line l
       LEFT JOIN wbs_task t ON t.id = l.task_id WHERE revision_id = $1 ORDER BY l.id`, [rid])).rows;
  const prev = round2(lines.reduce((s, l) => s + Number(l.previous_amount), 0));
  const delta = round2(lines.reduce((s, l) => s + Number(l.revision_amount), 0));
  return { ...rev, lines, totals: { previous_approved: prev, revision: delta, new_total: round2(prev + delta) },
           history: await getHistory(db, 'budget_revision', rev.id) };
}

const revLineSchema = z.object({
  transaction_type: z.enum(['hour', 'item', 'expense', 'revenue']),
  category: z.string().optional().nullable(),
  task_id: id.optional().nullable(),
  revision_amount: z.coerce.number().finite().refine((v) => v !== 0, 'Giá trị điều chỉnh phải khác 0'),
});

const revSchema = z.object({
  description: z.string().max(300).optional().nullable(),
  revision_date: dateStr.optional(),
  requested_date: dateStr.optional(),
  requester_type: z.enum(['customer', 'internal']).default('internal'),
  requested_by: z.string().max(100).optional().nullable(),
  comment: z.string().optional().nullable(),
  lines: z.array(revLineSchema).min(1, 'Phải có ít nhất 1 dòng điều chỉnh'),
});

async function writeRevisionLines(c, budget, revId, lines) {
  await validateLines(c, budget.project_id, lines);
  await c.query('DELETE FROM budget_revision_line WHERE revision_id = $1', [revId]);
  const seen = new Set();
  for (const l of lines) {
    const key = `${l.transaction_type}|${l.category ?? ''}|${l.task_id ?? 0}`;
    if (seen.has(key)) throw unprocessable('Trùng dòng điều chỉnh cho cùng loại/nhóm chi phí');
    seen.add(key);
    const bl = (await c.query(
      `SELECT * FROM budget_line WHERE budget_id=$1 AND transaction_type=$2 AND COALESCE(category,'')=COALESCE($3,'')
          AND COALESCE(task_id,0)=COALESCE($4,0)`, [budget.id, l.transaction_type, l.category ?? null, l.task_id ?? null])).rows[0];
    const prev = bl ? Number(bl.original_amount) + Number(bl.approved_revisions) : 0;
    if (prev + l.revision_amount < 0) {
      throw unprocessable(`Điều chỉnh giảm vượt ngân sách hiện có của ${l.transaction_type}/${l.category ?? ''} (${prev})`);
    }
    await c.query(
      `INSERT INTO budget_revision_line(revision_id, budget_line_id, task_id, transaction_type, category, previous_amount, revision_amount)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [revId, bl?.id ?? null, l.task_id ?? null, l.transaction_type, l.category ?? null, prev, l.revision_amount]);
  }
}

r.post('/budgets/:id/revisions', canManage, async (req, res) => {
  const b = parse(revSchema, req.body);
  const out = await tx(async (c) => {
    const budget = await mustBudget(c, req.params.id, true);
    await assertProjectOpen(c, budget.project_id);
    if (budget.status !== 'approved') throw unprocessable('Chỉ điều chỉnh ngân sách đã được duyệt');
    const open = await c.query(`SELECT code FROM budget_revision WHERE budget_id=$1 AND status IN ('created','submitted')`, [budget.id]);
    if (open.rows.length) throw unprocessable(`Đang có điều chỉnh ${open.rows[0].code} chưa hoàn tất`);
    const code = await nextNumber(c, 'budget_revision');
    const today = new Date().toISOString().slice(0, 10);
    const { rows: [rev] } = await c.query(
      `INSERT INTO budget_revision(code, budget_id, revision_date, requested_date, description, requester_type, requested_by, comment)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [code, budget.id, b.revision_date ?? today, b.requested_date ?? today, b.description ?? null, b.requester_type,
       b.requested_by ?? req.user.username, b.comment ?? null]);
    await writeRevisionLines(c, budget, rev.id, b.lines);
    await logHistory(c, { entityType: 'budget_revision', entityId: rev.id, action: 'create', toStatus: 'created', userId: req.user.id });
    return loadRevision(c, rev.id);
  });
  res.status(201).json(out);
});

r.get('/revisions/:id', async (req, res) => res.json(await loadRevision({ query }, req.params.id)));

r.put('/revisions/:id', canManage, async (req, res) => {
  const b = parse(revSchema.partial().extend({ lines: z.array(revLineSchema).min(1).optional() }), req.body);
  const out = await tx(async (c) => {
    const { rows } = await c.query('SELECT * FROM budget_revision WHERE id = $1 FOR UPDATE', [req.params.id]);
    if (!rows.length) throw notFound('Điều chỉnh ngân sách');
    const rev = rows[0];
    if (rev.status !== 'created') throw unprocessable('Chỉ sửa điều chỉnh ở trạng thái Created');
    await c.query(
      `UPDATE budget_revision SET description=COALESCE($2,description), revision_date=COALESCE($3,revision_date),
              requested_date=COALESCE($4,requested_date), requester_type=COALESCE($5,requester_type),
              requested_by=COALESCE($6,requested_by), comment=COALESCE($7,comment) WHERE id=$1`,
      [rev.id, b.description, b.revision_date, b.requested_date, b.requester_type, b.requested_by, b.comment]);
    if (b.lines) await writeRevisionLines(c, await mustBudget(c, rev.budget_id), rev.id, b.lines);
    return loadRevision(c, rev.id);
  });
  res.json(out);
});

r.delete('/revisions/:id', canManage, async (req, res) => {
  const { rowCount } = await query(`DELETE FROM budget_revision WHERE id = $1 AND status = 'created'`, [req.params.id]);
  if (!rowCount) throw unprocessable('Chỉ xóa được điều chỉnh ở trạng thái Created');
  res.status(204).end();
});

async function transitionRevision(c, rid, action, user, comment) {
  const { rows } = await c.query('SELECT * FROM budget_revision WHERE id = $1 FOR UPDATE', [rid]);
  if (!rows.length) throw notFound('Điều chỉnh ngân sách');
  const rev = rows[0];
  const budget = await mustBudget(c, rev.budget_id, true);
  const lines = (await c.query('SELECT * FROM budget_revision_line WHERE revision_id = $1', [rev.id])).rows;
  let to;
  if (action === 'submit') {
    if (rev.status !== 'created') throw unprocessable('Chỉ submit điều chỉnh ở trạng thái Created');
    to = 'submitted';
    for (const l of lines) if (l.budget_line_id) {
      await c.query('UPDATE budget_line SET unapproved_revisions = unapproved_revisions + $2 WHERE id = $1', [l.budget_line_id, l.revision_amount]);
    }
    const p = await getProject(c, budget.project_id);
    if (p.budget_auto_approve) {
      await c.query(`UPDATE budget_revision SET status = 'submitted' WHERE id = $1`, [rev.id]);
      await logHistory(c, { entityType: 'budget_revision', entityId: rev.id, action: 'submit', fromStatus: 'created', toStatus: 'submitted', comment, userId: user.id });
      return transitionRevision(c, rid, 'auto_approve', user, 'Hệ thống tự duyệt');
    }
  } else {
    if (rev.status !== 'submitted') throw unprocessable('Điều chỉnh chưa được submit');
    if (action === 'reject' && !comment) throw unprocessable('Phải nhập lý do từ chối');
    to = action === 'reject' ? 'rejected' : 'approved';
    for (const l of lines) {
      if (to === 'approved') {
        // Kiểm tra lại không âm tại thời điểm duyệt
        let blId = l.budget_line_id;
        if (!blId) {
          const { rows: [nl] } = await c.query(
            `INSERT INTO budget_line(budget_id, transaction_type, category, task_id, original_amount) VALUES ($1,$2,$3,$4,0)
             ON CONFLICT DO NOTHING RETURNING id`, [budget.id, l.transaction_type, l.category, l.task_id]);
          blId = nl?.id ?? (await c.query(
            `SELECT id FROM budget_line WHERE budget_id=$1 AND transaction_type=$2 AND COALESCE(category,'')=COALESCE($3,'') AND COALESCE(task_id,0)=COALESCE($4,0)`,
            [budget.id, l.transaction_type, l.category, l.task_id])).rows[0].id;
          await c.query('UPDATE budget_revision_line SET budget_line_id = $2 WHERE id = $1', [l.id, blId]);
          await c.query('UPDATE budget_line SET approved_revisions = approved_revisions + $2 WHERE id = $1', [blId, l.revision_amount]);
        } else {
          await c.query(
            `UPDATE budget_line SET approved_revisions = approved_revisions + $2, unapproved_revisions = unapproved_revisions - $2 WHERE id = $1`,
            [blId, l.revision_amount]);
        }
      } else if (l.budget_line_id) {
        await c.query('UPDATE budget_line SET unapproved_revisions = unapproved_revisions - $2 WHERE id = $1', [l.budget_line_id, l.revision_amount]);
      }
    }
  }
  await c.query(
    `UPDATE budget_revision SET status=$2::varchar, approved_by=CASE WHEN $2::varchar='approved' THEN $3::int END,
            approved_at=CASE WHEN $2::varchar='approved' THEN now() END WHERE id=$1`,
    [rev.id, to, action === 'auto_approve' ? null : user.id]);
  await logHistory(c, { entityType: 'budget_revision', entityId: rev.id, action, fromStatus: rev.status, toStatus: to, comment, userId: user.id });
  return loadRevision(c, rev.id);
}

r.post('/revisions/:id/submit', canManage, async (req, res) => {
  res.json(await tx((c) => transitionRevision(c, req.params.id, 'submit', req.user, req.body?.comment)));
});
r.post('/revisions/:id/approve', canApprove, async (req, res) => {
  res.json(await tx((c) => transitionRevision(c, req.params.id, 'approve', req.user, req.body?.comment)));
});
r.post('/revisions/:id/reject', canApprove, async (req, res) => {
  res.json(await tx((c) => transitionRevision(c, req.params.id, 'reject', req.user, req.body?.comment)));
});

export default r;
