import { Router } from 'express';
import { query, tx } from '../db.js';
import { canManage } from '../lib/auth.js';
import { parse, z, dateStr, id, money } from '../lib/validate.js';
import { notFound, unprocessable } from '../lib/errors.js';
import { nextNumber } from '../lib/sequence.js';
import { assertProjectOpen } from './projects.js';

const r = Router();

const SELECT = `
  SELECT f.*, p.code AS project_code, t.wbs_code, t.activity_number, t.name AS task_name, i.item_number, i.name AS item_name,
         w.full_name AS worker_name, f.quantity * f.cost_price AS cost_amount,
         CASE WHEN f.transaction_type = 'on_account' THEN f.sales_price ELSE f.quantity * f.sales_price END AS sales_amount
    FROM project_forecast f
    JOIN project p ON p.id = f.project_id
    LEFT JOIN wbs_task t ON t.id = f.task_id
    LEFT JOIN item i ON i.id = f.item_id
    LEFT JOIN worker w ON w.id = f.worker_id`;

r.get('/projects/:id/forecasts', async (req, res) => {
  const params = [req.params.id];
  let where = 'f.project_id = $1';
  if (req.query.type) { params.push(req.query.type); where += ` AND f.transaction_type = $${params.length}`; }
  if (req.query.model) { params.push(req.query.model); where += ` AND f.forecast_model = $${params.length}`; }
  res.json((await query(`${SELECT} WHERE ${where} ORDER BY f.transaction_type, f.project_date, f.id`, params)).rows);
});

const schema = z.object({
  transaction_type: z.enum(['hour', 'item', 'expense', 'on_account']),
  forecast_model: z.string().default('01'),
  project_date: dateStr,
  task_id: id.optional().nullable(),
  category: z.string().optional().nullable(),
  item_id: id.optional().nullable(),
  worker_id: id.optional().nullable(),
  description: z.string().max(300).optional().nullable(),
  funding_source: z.string().max(100).optional().nullable(),
  line_property: z.string().max(10).default('01'),
  quantity: z.coerce.number().positive('Số lượng phải > 0').default(1),
  unit: z.string().optional().nullable(),
  cost_price: money.optional(),
  sales_price: money.optional(),
  currency: z.string().length(3).default('VND'),
  dim_business_unit: z.string().optional().nullable(),
  dim_cost_center: z.string().optional().nullable(),
  dim_department: z.string().optional().nullable(),
  dim_division: z.string().optional().nullable(),
  dim_location: z.string().optional().nullable(),
});

async function normalize(c, projectId, b) {
  if (b.task_id) {
    const t = (await c.query('SELECT project_id FROM wbs_task WHERE id = $1', [b.task_id])).rows[0];
    if (!t || t.project_id !== projectId) throw unprocessable('Task không thuộc dự án');
  }
  const out = { ...b };
  if (b.transaction_type === 'on_account') {
    if (!b.description) throw unprocessable('Mốc doanh thu phải có mô tả (VD: TT lần 1)');
    if (!b.sales_price || b.sales_price <= 0) throw unprocessable('Giá trị doanh thu theo mốc phải > 0');
    out.cost_price = 0; out.quantity = 1; out.category = null; out.item_id = null; out.worker_id = null;
    return out;
  }
  if (b.transaction_type === 'item') {
    if (!b.item_id) throw unprocessable('Dự báo vật tư phải chọn mã vật tư');
    const it = (await c.query('SELECT * FROM item WHERE id = $1', [b.item_id])).rows[0];
    if (!it) throw unprocessable('Mã vật tư không tồn tại');
    out.category = b.category ?? it.category;
    out.unit = b.unit ?? it.unit;
    out.cost_price = b.cost_price ?? Number(it.cost_price);
    out.sales_price = b.sales_price ?? Number(it.sales_price);
  }
  if (b.transaction_type === 'hour' && b.worker_id) {
    const w = (await c.query('SELECT * FROM worker WHERE id = $1', [b.worker_id])).rows[0];
    if (!w) throw unprocessable('Nhân sự không tồn tại');
    out.cost_price = b.cost_price ?? Number(w.hourly_cost);
    out.unit = b.unit ?? 'H';
  }
  if (!out.category) throw unprocessable('Phải chọn nhóm chi phí (category)');
  const cat = (await c.query('SELECT * FROM cost_category WHERE code = $1', [out.category])).rows[0];
  if (!cat) throw unprocessable(`Nhóm chi phí ${out.category} không tồn tại`);
  if (cat.transaction_type !== b.transaction_type) {
    throw unprocessable(`Nhóm chi phí ${cat.code} thuộc loại "${cat.transaction_type}", không dùng cho dự báo "${b.transaction_type}"`);
  }
  out.cost_price = out.cost_price ?? 0;
  out.sales_price = out.sales_price ?? 0;
  return out;
}

async function checkRevenueCap(c, projectId, excludeId = 0) {
  const { rows: [x] } = await c.query(
    `SELECT pc.contract_value, COALESCE((SELECT SUM(sales_price) FROM project_forecast
        WHERE project_id = $1 AND transaction_type='on_account' AND id <> $2), 0) AS total
       FROM project p LEFT JOIN project_contract pc ON pc.id = p.contract_id WHERE p.id = $1`, [projectId, excludeId]);
  return x;
}

async function insertForecast(c, projectId, b) {
  const code = await nextNumber(c, 'transaction');
  const { rows } = await c.query(
    `INSERT INTO project_forecast(transaction_code, forecast_model, project_id, task_id, transaction_type, project_date,
        category, item_id, worker_id, description, funding_source, line_property, quantity, unit, cost_price, sales_price,
        currency, dim_business_unit, dim_cost_center, dim_department, dim_division, dim_location, invoice_status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23) RETURNING *`,
    [code, b.forecast_model, projectId, b.task_id ?? null, b.transaction_type, b.project_date, b.category ?? null,
     b.item_id ?? null, b.worker_id ?? null, b.description ?? null, b.funding_source ?? null, b.line_property,
     b.quantity, b.unit ?? null, b.cost_price, b.sales_price, b.currency, b.dim_business_unit ?? null,
     b.dim_cost_center ?? null, b.dim_department ?? null, b.dim_division ?? null, b.dim_location ?? null,
     b.transaction_type === 'on_account' ? 'pending' : 'none']);
  return rows[0];
}

r.post('/projects/:id/forecasts', canManage, async (req, res) => {
  const b = parse(schema, req.body);
  const out = await tx(async (c) => {
    const p = await assertProjectOpen(c, req.params.id);
    const n = await normalize(c, p.id, b);
    if (n.transaction_type === 'on_account') {
      const cap = await checkRevenueCap(c, p.id);
      if (cap.contract_value != null && cap.total + n.sales_price > cap.contract_value) {
        throw unprocessable(`Tổng doanh thu theo mốc (${cap.total + n.sales_price}) vượt giá trị hợp đồng (${cap.contract_value})`);
      }
    }
    return insertForecast(c, p.id, n);
  });
  res.status(201).json(out);
});

// Lập kế hoạch chi phí lương từ phân bổ nhân sự (giờ * đơn giá giờ công)
r.post('/projects/:id/forecasts/from-assignments', canManage, async (req, res) => {
  const out = await tx(async (c) => {
    const p = await assertProjectOpen(c, req.params.id);
    const rows = (await c.query(
      `SELECT a.*, t.category AS task_category, cc.transaction_type AS cat_type, w.hourly_cost
         FROM resource_assignment a JOIN wbs_task t ON t.id = a.task_id JOIN worker w ON w.id = a.worker_id
         LEFT JOIN cost_category cc ON cc.code = t.category
        WHERE t.project_id = $1 AND a.status = 'active'
          AND NOT EXISTS (SELECT 1 FROM project_forecast f WHERE f.project_id = $1 AND f.transaction_type='hour'
                            AND f.task_id = a.task_id AND f.worker_id = a.worker_id)`, [p.id])).rows;
    const def = (await c.query(`SELECT code FROM cost_category WHERE transaction_type='hour' ORDER BY code LIMIT 1`)).rows[0];
    const created = [];
    for (const a of rows) {
      created.push(await insertForecast(c, p.id, {
        transaction_type: 'hour', forecast_model: '01', project_date: a.start_date, task_id: a.task_id,
        category: a.cat_type === 'hour' ? a.task_category : def.code, worker_id: a.worker_id,
        description: 'Chi phí nhân công theo phân bổ', line_property: '01', quantity: Number(a.hours), unit: 'H',
        cost_price: Number(a.hourly_cost), sales_price: 0, currency: 'VND',
      }));
    }
    return created;
  });
  res.status(201).json(out);
});

async function loadForecast(c, fid) {
  const { rows } = await c.query('SELECT * FROM project_forecast WHERE id = $1 FOR UPDATE', [fid]);
  if (!rows.length) throw notFound('Dự báo');
  return rows[0];
}

r.put('/forecasts/:id', canManage, async (req, res) => {
  const out = await tx(async (c) => {
    const f = await loadForecast(c, req.params.id);
    await assertProjectOpen(c, f.project_id);
    if (f.invoice_status === 'invoiced' || f.invoice_status === 'paid') throw unprocessable('Mốc doanh thu đã xuất hóa đơn, không được sửa');
    const base = Object.fromEntries(Object.entries(f).filter(([, v]) => v !== null));
    const b = parse(schema, { ...base, ...req.body, transaction_type: f.transaction_type });
    const n = await normalize(c, f.project_id, b);
    if (n.transaction_type === 'on_account') {
      const cap = await checkRevenueCap(c, f.project_id, f.id);
      if (cap.contract_value != null && cap.total + n.sales_price > cap.contract_value) {
        throw unprocessable(`Tổng doanh thu theo mốc vượt giá trị hợp đồng (${cap.contract_value})`);
      }
    }
    const { rows } = await c.query(
      `UPDATE project_forecast SET forecast_model=$2, task_id=$3, project_date=$4, category=$5, item_id=$6, worker_id=$7,
              description=$8, funding_source=$9, line_property=$10, quantity=$11, unit=$12, cost_price=$13, sales_price=$14,
              currency=$15, dim_business_unit=$16, dim_cost_center=$17, dim_department=$18, dim_division=$19, dim_location=$20
        WHERE id=$1 RETURNING *`,
      [f.id, n.forecast_model, n.task_id ?? null, n.project_date, n.category ?? null, n.item_id ?? null, n.worker_id ?? null,
       n.description ?? null, n.funding_source ?? null, n.line_property, n.quantity, n.unit ?? null, n.cost_price, n.sales_price,
       n.currency, n.dim_business_unit ?? null, n.dim_cost_center ?? null, n.dim_department ?? null, n.dim_division ?? null, n.dim_location ?? null]);
    return rows[0];
  });
  res.json(out);
});

r.delete('/forecasts/:id', canManage, async (req, res) => {
  await tx(async (c) => {
    const f = await loadForecast(c, req.params.id);
    await assertProjectOpen(c, f.project_id);
    if (f.invoice_status === 'invoiced' || f.invoice_status === 'paid') throw unprocessable('Mốc doanh thu đã xuất hóa đơn, không được xóa');
    await c.query('DELETE FROM project_forecast WHERE id = $1', [f.id]);
  });
  res.status(204).end();
});

// Xuất hóa đơn theo mốc thanh toán => ghi nhận doanh thu thực tế
r.post('/forecasts/:id/invoice', canManage, async (req, res) => {
  const b = parse(z.object({ invoice_date: dateStr.optional() }), req.body);
  const out = await tx(async (c) => {
    const f = await loadForecast(c, req.params.id);
    await assertProjectOpen(c, f.project_id);
    if (f.transaction_type !== 'on_account') throw unprocessable('Chỉ xuất hóa đơn cho mốc doanh thu (on-account)');
    if (f.invoice_status !== 'pending') throw unprocessable('Mốc doanh thu đã được xuất hóa đơn');
    const code = await nextNumber(c, 'actual');
    await c.query(
      `INSERT INTO project_transaction(code, project_id, task_id, transaction_type, trans_date, description, amount, created_by)
       VALUES ($1,$2,$3,'revenue',$4,$5,$6,$7)`,
      [code, f.project_id, f.task_id, b.invoice_date ?? new Date().toISOString().slice(0, 10), `Hóa đơn ${f.description}`, f.sales_price, req.user.id]);
    return (await c.query(`UPDATE project_forecast SET invoice_status='invoiced' WHERE id=$1 RETURNING *`, [f.id])).rows[0];
  });
  res.json(out);
});

r.post('/forecasts/:id/paid', canManage, async (req, res) => {
  const out = await tx(async (c) => {
    const f = await loadForecast(c, req.params.id);
    if (f.invoice_status !== 'invoiced') throw unprocessable('Chỉ ghi nhận thanh toán cho mốc đã xuất hóa đơn');
    return (await c.query(`UPDATE project_forecast SET invoice_status='paid' WHERE id=$1 RETURNING *`, [f.id])).rows[0];
  });
  res.json(out);
});

export default r;
