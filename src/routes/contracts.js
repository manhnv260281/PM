import { Router } from 'express';
import { query, tx } from '../db.js';
import { canManage } from '../lib/auth.js';
import { parse, z, money, dateStr, id } from '../lib/validate.js';
import { notFound } from '../lib/errors.js';
import { nextNumber } from '../lib/sequence.js';

const r = Router();

const SELECT = `SELECT pc.*, c.account AS customer_account, c.name AS customer_name,
       (SELECT string_agg(p.code, ', ' ORDER BY p.code) FROM project p WHERE p.contract_id = pc.id) AS projects
  FROM project_contract pc JOIN customer c ON c.id = pc.customer_id`;

r.get('/', async (_req, res) => res.json((await query(`${SELECT} ORDER BY pc.id DESC`)).rows));

r.get('/:id', async (req, res) => {
  const { rows } = await query(`${SELECT} WHERE pc.id = $1`, [req.params.id]);
  if (!rows.length) throw notFound('Hợp đồng');
  res.json(rows[0]);
});

const schema = z.object({
  name: z.string().trim().min(1).max(300),
  customer_id: id,
  contract_value: money.default(0),
  currency: z.string().length(3).default('VND'),
  sign_date: dateStr.optional().nullable(),
  start_date: dateStr.optional().nullable(),
  end_date: dateStr.optional().nullable(),
  retention_pct: z.coerce.number().min(0).max(100).default(0),
  status: z.enum(['draft', 'active', 'closed']).default('draft'),
}).refine((b) => !b.start_date || !b.end_date || b.end_date >= b.start_date, { message: 'Ngày kết thúc phải sau ngày bắt đầu', path: ['end_date'] });

r.post('/', canManage, async (req, res) => {
  const b = parse(schema, req.body);
  const row = await tx(async (c) => {
    const code = await nextNumber(c, 'contract');
    const { rows } = await c.query(
      `INSERT INTO project_contract(code, name, customer_id, contract_value, currency, sign_date, start_date, end_date, retention_pct, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [code, b.name, b.customer_id, b.contract_value, b.currency, b.sign_date ?? null, b.start_date ?? null, b.end_date ?? null, b.retention_pct, b.status]
    );
    return rows[0];
  });
  res.status(201).json(row);
});

r.put('/:id', canManage, async (req, res) => {
  const cur = (await query('SELECT * FROM project_contract WHERE id = $1', [req.params.id])).rows[0];
  if (!cur) throw notFound('Hợp đồng');
  const b = parse(schema, { ...cur, ...req.body, contract_value: req.body?.contract_value ?? cur.contract_value });
  const { rows } = await query(
    `UPDATE project_contract SET name=$2, customer_id=$3, contract_value=$4, currency=$5, sign_date=$6,
            start_date=$7, end_date=$8, retention_pct=$9, status=$10 WHERE id=$1 RETURNING *`,
    [cur.id, b.name, b.customer_id, b.contract_value, b.currency, b.sign_date ?? null, b.start_date ?? null, b.end_date ?? null, b.retention_pct, b.status]
  );
  res.json(rows[0]);
});

export default r;
