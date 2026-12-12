import { Router } from 'express';
import { query, tx } from '../db.js';
import { canManage, canApprove } from '../lib/auth.js';
import { parse, z, money, dateStr, id } from '../lib/validate.js';
import { notFound, unprocessable } from '../lib/errors.js';
import { nextNumber } from '../lib/sequence.js';
import { logHistory, getHistory } from '../lib/history.js';
import { createProject } from './projects.js';

const r = Router();

const TOTALS_SQL = `
  SELECT q.*, c.account AS customer_account, c.name AS customer_name,
         ic.account AS invoice_account, o.code AS opportunity_code, p.code AS project_code,
         COALESCE(t.total_cost, 0) AS total_cost, COALESCE(t.total_sales, 0) AS total_sales,
         COALESCE(stg.rate, 0) AS tax_rate
    FROM quotation q
    JOIN customer c ON c.id = q.customer_id
    LEFT JOIN customer ic ON ic.id = q.invoice_customer_id
    LEFT JOIN opportunity o ON o.id = q.opportunity_id
    LEFT JOIN project p ON p.id = q.project_id
    LEFT JOIN sales_tax_group stg ON stg.code = q.sales_tax_group
    LEFT JOIN LATERAL (
      SELECT SUM(quantity * cost_price) AS total_cost, SUM(quantity * sales_price) AS total_sales
        FROM quotation_line WHERE quotation_id = q.id) t ON TRUE`;

function decorate(q) {
  const tax = Math.round(q.total_sales * q.tax_rate) / 100;
  return { ...q, tax_amount: tax, total_with_tax: Math.round((q.total_sales + tax) * 100) / 100,
           margin: q.total_sales - q.total_cost,
           margin_pct: q.total_sales ? Math.round(((q.total_sales - q.total_cost) / q.total_sales) * 10000) / 100 : 0 };
}

export async function loadQuotation(db, qid) {
  const { rows } = await db.query(`${TOTALS_SQL} WHERE q.id = $1`, [qid]);
  if (!rows.length) throw notFound('Hồ sơ thầu');
  return decorate(rows[0]);
}

r.get('/', async (req, res) => {
  const where = [];
  const params = [];
  if (req.query.status) { params.push(req.query.status); where.push(`q.status = $${params.length}`); }
  if (req.query.customer) { params.push(req.query.customer); where.push(`c.account = $${params.length}`); }
  if (req.query.q) { params.push(`%${req.query.q}%`); where.push(`(q.code ILIKE $${params.length} OR q.name ILIKE $${params.length} OR c.name ILIKE $${params.length})`); }
  const sql = `${TOTALS_SQL} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY q.id DESC`;
  res.json((await query(sql, params)).rows.map(decorate));
});

r.get('/:id', async (req, res) => {
  const q = await loadQuotation({ query }, req.params.id);
  const lines = (await query(
    `SELECT l.*, i.item_number, cc.transaction_type, l.quantity * l.cost_price AS cost_amount,
            l.quantity * l.sales_price AS sales_amount
       FROM quotation_line l
       JOIN cost_category cc ON cc.code = l.category
       LEFT JOIN item i ON i.id = l.item_id
      WHERE quotation_id = $1 ORDER BY line_no`, [q.id])).rows;
  res.json({ ...q, lines, history: await getHistory({ query }, 'quotation', q.id) });
});

const headerSchema = z.object({
  name: z.string().trim().min(1).max(300),
  quotation_type: z.enum(['fixed_price', 'time_material', 'investment']).default('fixed_price'),
  sales_unit: z.string().max(20).default('TLC'),
  customer_id: id,
  invoice_customer_id: id.optional().nullable(),
  contact: z.string().max(200).optional().nullable(),
  delivery_name: z.string().max(300).optional().nullable(),
  delivery_address: z.string().optional().nullable(),
  sales_tax_group: z.string().optional().nullable(),
  valid_until: dateStr.optional().nullable(),
});

const lineSchema = z.object({
  description: z.string().trim().min(1).max(300),
  category: z.string().min(1),
  item_id: id.optional().nullable(),
  quantity: z.coerce.number().positive('Số lượng phải > 0'),
  unit: z.string().optional().nullable(),
  cost_price: money,
  sales_price: money,
});

async function insertLine(client, qid, l) {
  const cat = (await client.query('SELECT * FROM cost_category WHERE code = $1', [l.category])).rows[0];
  if (!cat) throw unprocessable(`Nhóm chi phí ${l.category} không tồn tại`);
  if (cat.transaction_type === 'item' && !l.item_id) throw unprocessable('Dòng vật tư phải chọn mã vật tư (item)');
  const { rows: [{ n }] } = await client.query('SELECT COALESCE(MAX(line_no),0)+1 AS n FROM quotation_line WHERE quotation_id=$1', [qid]);
  const { rows } = await client.query(
    `INSERT INTO quotation_line(quotation_id, line_no, description, category, item_id, quantity, unit, cost_price, sales_price)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [qid, n, l.description, l.category, l.item_id ?? null, l.quantity, l.unit ?? null, l.cost_price, l.sales_price]
  );
  return rows[0];
}

r.post('/', canManage, async (req, res) => {
  const b = parse(headerSchema.extend({ lines: z.array(lineSchema).default([]) }), req.body);
  const out = await tx(async (c) => {
    const code = await nextNumber(c, 'quotation');
    const { rows } = await c.query(
      `INSERT INTO quotation(code, name, quotation_type, sales_unit, customer_id, invoice_customer_id, contact,
                             delivery_name, delivery_address, sales_tax_group, valid_until, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
      [code, b.name, b.quotation_type, b.sales_unit, b.customer_id, b.invoice_customer_id ?? b.customer_id, b.contact ?? null,
       b.delivery_name ?? null, b.delivery_address ?? null, b.sales_tax_group ?? null, b.valid_until ?? null, req.user.id]
    );
    for (const l of b.lines) await insertLine(c, rows[0].id, l);
    await logHistory(c, { entityType: 'quotation', entityId: rows[0].id, action: 'create', toStatus: 'created', userId: req.user.id });
    return loadQuotation(c, rows[0].id);
  });
  res.status(201).json(out);
});

async function lockEditable(c, qid) {
  const { rows } = await c.query('SELECT * FROM quotation WHERE id = $1 FOR UPDATE', [qid]);
  if (!rows.length) throw notFound('Hồ sơ thầu');
  if (!['created', 'rejected'].includes(rows[0].status)) {
    throw unprocessable(`Hồ sơ thầu ở trạng thái "${rows[0].status}" không được sửa`);
  }
  return rows[0];
}

r.put('/:id', canManage, async (req, res) => {
  const b = parse(headerSchema.partial(), req.body);
  const out = await tx(async (c) => {
    const q = await lockEditable(c, req.params.id);
    const m = { ...q, ...Object.fromEntries(Object.entries(b).filter(([, v]) => v !== undefined)) };
    await c.query(
      `UPDATE quotation SET name=$2, quotation_type=$3, sales_unit=$4, customer_id=$5, invoice_customer_id=$6,
              contact=$7, delivery_name=$8, delivery_address=$9, sales_tax_group=$10, valid_until=$11,
              status='created', updated_at=now() WHERE id=$1`,
      [q.id, m.name, m.quotation_type, m.sales_unit, m.customer_id, m.invoice_customer_id, m.contact,
       m.delivery_name, m.delivery_address, m.sales_tax_group, m.valid_until]
    );
    if (q.status === 'rejected') await logHistory(c, { entityType: 'quotation', entityId: q.id, action: 'reopen', fromStatus: 'rejected', toStatus: 'created', userId: req.user.id });
    return loadQuotation(c, q.id);
  });
  res.json(out);
});

r.delete('/:id', canManage, async (req, res) => {
  await tx(async (c) => {
    const q = await lockEditable(c, req.params.id);
    await c.query('DELETE FROM quotation WHERE id = $1', [q.id]);
  });
  res.status(204).end();
});

r.post('/:id/lines', canManage, async (req, res) => {
  const l = parse(lineSchema, req.body);
  const line = await tx(async (c) => {
    const q = await lockEditable(c, req.params.id);
    return insertLine(c, q.id, l);
  });
  res.status(201).json(line);
});

r.delete('/:id/lines/:lineId', canManage, async (req, res) => {
  await tx(async (c) => {
    const q = await lockEditable(c, req.params.id);
    const { rowCount } = await c.query('DELETE FROM quotation_line WHERE id = $1 AND quotation_id = $2', [req.params.lineId, q.id]);
    if (!rowCount) throw notFound('Dòng hồ sơ thầu');
  });
  res.status(204).end();
});

// --- Workflow -------------------------------------------------------
const TRANSITIONS = {
  submit:  { from: ['created', 'rejected'], to: 'submitted', guard: canManage },
  approve: { from: ['submitted'], to: 'approved', guard: canApprove },
  reject:  { from: ['submitted'], to: 'rejected', guard: canApprove },
  send:    { from: ['approved'], to: 'sent', guard: canManage },
  confirm: { from: ['sent'], to: 'confirmed', guard: canManage },
  lost:    { from: ['sent', 'approved'], to: 'lost', guard: canManage },
};

for (const [action, t] of Object.entries(TRANSITIONS)) {
  r.post(`/:id/${action}`, t.guard, async (req, res) => {
    const comment = req.body?.comment ?? null;
    const out = await tx(async (c) => {
      const { rows } = await c.query('SELECT * FROM quotation WHERE id = $1 FOR UPDATE', [req.params.id]);
      if (!rows.length) throw notFound('Hồ sơ thầu');
      const q = rows[0];
      if (!t.from.includes(q.status)) {
        throw unprocessable(`Không thể "${action}" hồ sơ thầu ở trạng thái "${q.status}"`);
      }
      if (action === 'submit') {
        const { rows: [{ n }] } = await c.query('SELECT count(*) AS n FROM quotation_line WHERE quotation_id = $1', [q.id]);
        if (n === 0) throw unprocessable('Hồ sơ thầu phải có ít nhất một dòng hạng mục trước khi gửi duyệt');
      }
      if (action === 'reject' && !comment) throw unprocessable('Phải nhập lý do từ chối');
      await c.query('UPDATE quotation SET status = $2, updated_at = now() WHERE id = $1', [q.id, t.to]);
      if (q.opportunity_id && (action === 'confirm' || action === 'lost')) {
        await c.query('UPDATE opportunity SET status = $2 WHERE id = $1', [q.opportunity_id, action === 'confirm' ? 'won' : 'lost']);
      }
      await logHistory(c, { entityType: 'quotation', entityId: q.id, action, fromStatus: q.status, toStatus: t.to, comment, userId: req.user.id });
      return loadQuotation(c, q.id);
    });
    res.json(out);
  });
}

r.post('/:id/opportunity', canManage, async (req, res) => {
  const out = await tx(async (c) => {
    const q = await loadQuotation(c, req.params.id);
    if (q.opportunity_id) throw unprocessable(`Hồ sơ thầu đã có cơ hội ${q.opportunity_code}`);
    const code = await nextNumber(c, 'opportunity');
    const { rows } = await c.query(
      'INSERT INTO opportunity(code, customer_id, name, est_value) VALUES ($1,$2,$3,$4) RETURNING *',
      [code, q.customer_id, q.name, q.total_sales]
    );
    await c.query('UPDATE quotation SET opportunity_id = $2 WHERE id = $1', [q.id, rows[0].id]);
    await logHistory(c, { entityType: 'quotation', entityId: q.id, action: 'create_opportunity', comment: code, userId: req.user.id });
    return rows[0];
  });
  res.status(201).json(out);
});

// Chuyển hồ sơ thầu đã xác nhận thành hợp đồng + dự án thương mại
r.post('/:id/convert', canManage, async (req, res) => {
  const b = parse(z.object({
    start_date: dateStr,
    end_date: dateStr.optional().nullable(),
    project_group: z.enum(['TM', 'NB']).default('TM'),
    sign_date: dateStr.optional().nullable(),
    retention_pct: z.coerce.number().min(0).max(100).default(0),
  }), req.body);
  const out = await tx(async (c) => {
    const { rows } = await c.query('SELECT * FROM quotation WHERE id = $1 FOR UPDATE', [req.params.id]);
    if (!rows.length) throw notFound('Hồ sơ thầu');
    if (rows[0].status !== 'confirmed') throw unprocessable('Chỉ chuyển thành dự án khi hồ sơ thầu đã được khách hàng xác nhận (confirmed)');
    if (rows[0].project_id) throw unprocessable('Hồ sơ thầu đã được chuyển thành dự án');
    const q = await loadQuotation(c, rows[0].id);
    const contractCode = await nextNumber(c, 'contract');
    const { rows: [contract] } = await c.query(
      `INSERT INTO project_contract(code, name, customer_id, contract_value, sign_date, start_date, end_date, retention_pct, status, quotation_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'active',$9) RETURNING *`,
      [contractCode, q.name, q.customer_id, q.total_with_tax, b.sign_date ?? b.start_date, b.start_date, b.end_date ?? null, b.retention_pct, q.id]
    );
    const project = await createProject(c, {
      name: q.name, project_type: q.quotation_type, project_group: b.project_group,
      contract_id: contract.id, customer_id: q.customer_id, quotation_id: q.id,
      start_date: b.start_date, end_date: b.end_date ?? null,
    }, req.user.id);
    // Sinh dự báo chi phí (model 01) từ các dòng hồ sơ thầu
    const lines = (await c.query(
      `SELECT l.*, cc.transaction_type FROM quotation_line l JOIN cost_category cc ON cc.code = l.category
        WHERE quotation_id = $1 ORDER BY line_no`, [q.id])).rows;
    for (const l of lines) {
      if (!['hour', 'item', 'expense'].includes(l.transaction_type)) continue;
      const tcode = await nextNumber(c, 'transaction');
      await c.query(
        `INSERT INTO project_forecast(transaction_code, forecast_model, project_id, transaction_type, project_date,
                                      category, item_id, description, quantity, unit, cost_price, sales_price)
         VALUES ($1,'01',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [tcode, project.id, l.transaction_type, b.start_date, l.category, l.item_id, l.description, l.quantity, l.unit, l.cost_price, l.sales_price]
      );
    }
    await c.query('UPDATE quotation SET project_id = $2 WHERE id = $1', [q.id, project.id]);
    await logHistory(c, { entityType: 'quotation', entityId: q.id, action: 'convert', comment: `${contract.code} / ${project.code}`, userId: req.user.id });
    return { contract, project };
  });
  res.status(201).json(out);
});

export default r;
