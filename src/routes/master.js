import { Router } from 'express';
import { query } from '../db.js';
import { canManage, requireRole } from '../lib/auth.js';
import { parse, z, money } from '../lib/validate.js';
import { notFound } from '../lib/errors.js';

const r = Router();

const LISTS = {
  'legal-entities': 'SELECT * FROM legal_entity ORDER BY code',
  departments: 'SELECT * FROM department ORDER BY code',
  customers: 'SELECT * FROM customer ORDER BY account',
  workers: `SELECT w.*, d.name AS department_name FROM worker w
              LEFT JOIN department d ON d.code = w.department ORDER BY w.full_name`,
  categories: 'SELECT * FROM cost_category ORDER BY code',
  units: 'SELECT * FROM unit ORDER BY code',
  items: 'SELECT * FROM item ORDER BY item_number',
  'tax-groups': 'SELECT * FROM sales_tax_group ORDER BY code',
  dimensions: 'SELECT * FROM financial_dimension_value ORDER BY dimension, code',
  'forecast-models': 'SELECT * FROM forecast_model ORDER BY code',
  users: 'SELECT id, username, full_name, role, is_active FROM app_user ORDER BY username',
};

r.get('/:type', async (req, res) => {
  const sql = LISTS[req.params.type];
  if (!sql) throw notFound('Danh mục');
  res.json((await query(sql)).rows);
});

const customerSchema = z.object({
  account: z.string().trim().min(1).max(30),
  name: z.string().trim().min(1).max(300),
  account_type: z.enum(['customer', 'prospect']).default('customer'),
  tax_code: z.string().max(20).optional().nullable(),
  address: z.string().optional().nullable(),
  contact: z.string().max(200).optional().nullable(),
  phone: z.string().max(30).optional().nullable(),
});

r.post('/customers', canManage, async (req, res) => {
  const b = parse(customerSchema, req.body);
  const { rows } = await query(
    `INSERT INTO customer(account, name, account_type, tax_code, address, contact, phone)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [b.account, b.name, b.account_type, b.tax_code ?? null, b.address ?? null, b.contact ?? null, b.phone ?? null]
  );
  res.status(201).json(rows[0]);
});

r.put('/customers/:id', canManage, async (req, res) => {
  const b = parse(customerSchema.partial(), req.body);
  const { rows } = await query(
    `UPDATE customer SET account = COALESCE($2, account), name = COALESCE($3, name),
        account_type = COALESCE($4, account_type), tax_code = COALESCE($5, tax_code),
        address = COALESCE($6, address), contact = COALESCE($7, contact), phone = COALESCE($8, phone)
      WHERE id = $1 RETURNING *`,
    [req.params.id, b.account, b.name, b.account_type, b.tax_code, b.address, b.contact, b.phone]
  );
  if (!rows.length) throw notFound('Khách hàng');
  res.json(rows[0]);
});

const workerSchema = z.object({
  code: z.string().trim().min(1).max(30),
  full_name: z.string().trim().min(1).max(200),
  legal_entity: z.string().default('tlc'),
  department: z.string().optional().nullable(),
  title: z.string().max(100).optional().nullable(),
  hourly_cost: money.default(0),
  hours_per_day: z.coerce.number().positive().max(24).default(8),
});

r.post('/workers', requireRole('pm'), async (req, res) => {
  const b = parse(workerSchema, req.body);
  const { rows } = await query(
    `INSERT INTO worker(code, full_name, legal_entity, department, title, hourly_cost, hours_per_day)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [b.code, b.full_name, b.legal_entity, b.department ?? null, b.title ?? null, b.hourly_cost, b.hours_per_day]
  );
  res.status(201).json(rows[0]);
});

const itemSchema = z.object({
  item_number: z.string().trim().min(1).max(30),
  name: z.string().trim().min(1).max(300),
  unit: z.string().min(1),
  cost_price: money.default(0),
  sales_price: money.default(0),
  category: z.string().optional().nullable(),
});

r.post('/items', canManage, async (req, res) => {
  const b = parse(itemSchema, req.body);
  const { rows } = await query(
    `INSERT INTO item(item_number, name, unit, cost_price, sales_price, category)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [b.item_number, b.name, b.unit, b.cost_price, b.sales_price, b.category ?? null]
  );
  res.status(201).json(rows[0]);
});

export default r;
