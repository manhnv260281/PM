import { Router } from 'express';
import { query, tx } from '../db.js';
import { canUpdateProgress } from '../lib/auth.js';
import { parse, z, dateStr, id, money } from '../lib/validate.js';
import { unprocessable } from '../lib/errors.js';
import { nextNumber } from '../lib/sequence.js';
import { assertProjectOpen } from './projects.js';
import { round2 } from '../lib/wbs.js';

const r = Router();

r.get('/projects/:id/transactions', async (req, res) => {
  const params = [req.params.id];
  let where = 't.project_id = $1';
  if (req.query.type) { params.push(req.query.type); where += ` AND t.transaction_type = $${params.length}`; }
  const { rows } = await query(
    `SELECT t.*, w.full_name AS worker_name, i.item_number, k.wbs_code, u.username AS created_by_username
       FROM project_transaction t LEFT JOIN worker w ON w.id = t.worker_id LEFT JOIN item i ON i.id = t.item_id
       LEFT JOIN wbs_task k ON k.id = t.task_id LEFT JOIN app_user u ON u.id = t.created_by
      WHERE ${where} ORDER BY t.trans_date DESC, t.id DESC`, params);
  res.json(rows);
});

/**
 * Kiểm soát ngân sách: so sánh số tiền giao dịch với ngân sách còn lại của dòng tương ứng.
 * Trả về { ok, remaining, budget, actual, message }.
 */
export async function checkBudget(c, project, { transaction_type, category, task_id, amount }) {
  const budget = (await c.query(`SELECT * FROM project_budget WHERE project_id = $1`, [project.id])).rows[0];
  if (!budget || budget.status !== 'approved') {
    return { ok: false, noBudget: true, message: `Dự án ${project.code} chưa có ngân sách được duyệt` };
  }
  const lines = (await c.query(
    `SELECT * FROM v_budget_line WHERE budget_id = $1 AND transaction_type = $2 AND COALESCE(category,'') = COALESCE($3,'')
        AND (task_id IS NULL OR task_id = $4) ORDER BY task_id NULLS LAST LIMIT 1`,
    [budget.id, transaction_type, category, task_id ?? 0])).rows;
  if (!lines.length) return { ok: false, message: `Không có ngân sách cho ${transaction_type}/${category}` };
  const l = lines[0];
  const remaining = round2(Number(l.total_budget) - Number(l.actual_amount));
  return {
    ok: amount <= remaining + 1e-9, remaining, budget: Number(l.total_budget), actual: Number(l.actual_amount),
    message: amount > remaining ? `Vượt ngân sách ${transaction_type}/${category}: còn lại ${remaining}, phát sinh ${amount}` : null,
  };
}

r.post('/projects/:id/transactions', canUpdateProgress, async (req, res) => {
  const b = parse(z.object({
    transaction_type: z.enum(['hour', 'item', 'expense']),
    category: z.string().min(1),
    task_id: id.optional().nullable(),
    trans_date: dateStr,
    description: z.string().max(300).optional().nullable(),
    quantity: z.coerce.number().positive().default(1),
    amount: money.optional(),
    worker_id: id.optional().nullable(),
    item_id: id.optional().nullable(),
  }), req.body);
  const out = await tx(async (c) => {
    const p = await assertProjectOpen(c, req.params.id);
    if (p.status === 'created') throw unprocessable('Dự án chưa triển khai (created), chưa ghi nhận chi phí thực tế');
    const cat = (await c.query('SELECT * FROM cost_category WHERE code = $1', [b.category])).rows[0];
    if (!cat || cat.transaction_type !== b.transaction_type) throw unprocessable('Nhóm chi phí không hợp lệ với loại giao dịch');
    if (b.task_id) {
      const t = (await c.query('SELECT project_id FROM wbs_task WHERE id = $1', [b.task_id])).rows[0];
      if (!t || t.project_id !== p.id) throw unprocessable('Task không thuộc dự án');
    }
    let amount = b.amount;
    if (amount == null && b.transaction_type === 'hour' && b.worker_id) {
      const w = (await c.query('SELECT hourly_cost FROM worker WHERE id = $1', [b.worker_id])).rows[0];
      if (!w) throw unprocessable('Nhân sự không tồn tại');
      amount = round2(b.quantity * Number(w.hourly_cost));
    }
    if (amount == null && b.transaction_type === 'item' && b.item_id) {
      const it = (await c.query('SELECT cost_price FROM item WHERE id = $1', [b.item_id])).rows[0];
      if (!it) throw unprocessable('Vật tư không tồn tại');
      amount = round2(b.quantity * Number(it.cost_price));
    }
    if (amount == null) throw unprocessable('Phải nhập số tiền');
    const warnings = [];
    let over = false;
    if (p.budget_control !== 'off') {
      const chk = await checkBudget(c, p, { ...b, amount });
      if (!chk.ok) {
        if (p.budget_control === 'block') throw unprocessable(chk.message, { remaining: chk.remaining });
        warnings.push(chk.message);
        over = !chk.noBudget;
      }
    }
    const code = await nextNumber(c, 'actual');
    const { rows } = await c.query(
      `INSERT INTO project_transaction(code, project_id, task_id, transaction_type, category, trans_date, description, quantity,
                                       amount, worker_id, item_id, over_budget, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
      [code, p.id, b.task_id ?? null, b.transaction_type, b.category, b.trans_date, b.description ?? null, b.quantity,
       amount, b.worker_id ?? null, b.item_id ?? null, over, req.user.id]);
    return { ...rows[0], warnings };
  });
  res.status(201).json(out);
});

export default r;
