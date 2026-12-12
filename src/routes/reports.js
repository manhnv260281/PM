import { Router } from 'express';
import { query } from '../db.js';
import { parse, z, id } from '../lib/validate.js';
import { projectPercentComplete, round2 } from '../lib/wbs.js';

const r = Router();

async function dashboard(projectId) {
  const pf = projectId ? 'AND p.id = $1' : '';
  const params = projectId ? [projectId] : [];
  const projects = (await query(
    `SELECT p.id, p.code, p.name, p.status, p.project_group,
       COALESCE((SELECT SUM(bl.original_amount + bl.approved_revisions) FROM budget_line bl JOIN project_budget b ON b.id = bl.budget_id
                  WHERE b.project_id = p.id AND b.status = 'approved' AND bl.transaction_type <> 'revenue'), 0) AS budget,
       COALESCE((SELECT SUM(amount) FROM project_transaction t WHERE t.project_id = p.id AND t.transaction_type <> 'revenue'), 0) AS actual_cost,
       COALESCE((SELECT SUM(amount) FROM project_transaction t WHERE t.project_id = p.id AND t.transaction_type = 'revenue'), 0) AS revenue,
       COALESCE((SELECT SUM(sales_price) FROM project_forecast f WHERE f.project_id = p.id AND f.transaction_type = 'on_account'), 0) AS planned_revenue
     FROM project p WHERE TRUE ${pf} ORDER BY p.code`, params)).rows;
  const tasks = (await query(
    `SELECT t.id, t.parent_id, t.project_id, t.effort_hours, t.percent_complete, t.status, t.finish_date
       FROM wbs_task t JOIN project p ON p.id = t.project_id WHERE TRUE ${pf}`, params)).rows;
  for (const p of projects) {
    const mine = tasks.filter((t) => t.project_id === p.id);
    p.percent_complete = projectPercentComplete(mine);
    p.variance = round2(p.budget - p.actual_cost);
    p.margin = round2(p.revenue - p.actual_cost);
  }
  const parents = new Set(tasks.filter((t) => t.parent_id).map((t) => t.parent_id));
  const leaves = tasks.filter((t) => !parents.has(t.id));
  const today = new Date().toISOString().slice(0, 10);
  const kpi = {
    projects: projects.length,
    by_status: projects.reduce((m, p) => ({ ...m, [p.status]: (m[p.status] || 0) + 1 }), {}),
    percent_complete: projectPercentComplete(tasks),
    tasks: leaves.length,
    completed_tasks: leaves.filter((t) => t.status === 'completed').length,
    delayed_tasks: leaves.filter((t) => t.status === 'delayed').length,
    overdue_tasks: leaves.filter((t) => t.status !== 'completed' && t.finish_date < today).length,
  };

  const costAnalysis = (await query(
    `WITH b AS (
       SELECT bl.transaction_type, SUM(bl.original_amount + bl.approved_revisions) AS budget
         FROM budget_line bl JOIN project_budget pb ON pb.id = bl.budget_id JOIN project p ON p.id = pb.project_id
        WHERE pb.status = 'approved' ${pf} GROUP BY 1),
     a AS (
       SELECT t.transaction_type, SUM(t.amount) AS actual FROM project_transaction t JOIN project p ON p.id = t.project_id
        WHERE TRUE ${pf} GROUP BY 1),
     f AS (
       SELECT CASE WHEN f.transaction_type='on_account' THEN 'revenue' ELSE f.transaction_type END AS transaction_type,
              SUM(CASE WHEN f.transaction_type='on_account' THEN f.sales_price ELSE f.quantity*f.cost_price END) AS forecast
         FROM project_forecast f JOIN project p ON p.id = f.project_id WHERE TRUE ${pf} GROUP BY 1)
     SELECT k.transaction_type, COALESCE(f.forecast,0) AS forecast, COALESCE(b.budget,0) AS budget, COALESCE(a.actual,0) AS actual
       FROM (VALUES ('hour',1),('item',2),('expense',3),('revenue',4)) AS k(transaction_type, o)
       LEFT JOIN b ON b.transaction_type = k.transaction_type
       LEFT JOIN a ON a.transaction_type = k.transaction_type
       LEFT JOIN f ON f.transaction_type = k.transaction_type
      ORDER BY k.o`, params)).rows.map((x) => ({
        ...x, variance: round2(x.budget - x.actual), used_pct: x.budget ? round2((x.actual / x.budget) * 100) : 0 }));

  const monthly = (await query(
    `SELECT to_char(date_trunc('month', t.trans_date), 'YYYY-MM') AS month,
            SUM(CASE WHEN t.transaction_type <> 'revenue' THEN t.amount ELSE 0 END) AS cost,
            SUM(CASE WHEN t.transaction_type = 'revenue' THEN t.amount ELSE 0 END) AS revenue
       FROM project_transaction t JOIN project p ON p.id = t.project_id WHERE TRUE ${pf}
      GROUP BY 1 ORDER BY 1`, params)).rows;
  let cum = 0;
  const cashPosition = monthly.map((m) => { cum += m.revenue - m.cost; return { ...m, net: round2(m.revenue - m.cost), cumulative: round2(cum) }; });

  const invoices = (await query(
    `SELECT f.id, p.code AS project_code, f.description, f.project_date, f.sales_price, f.invoice_status
       FROM project_forecast f JOIN project p ON p.id = f.project_id
      WHERE f.transaction_type = 'on_account' ${pf} ORDER BY f.project_date`, params)).rows;

  const alerts = [];
  const rev = (await query(
    `SELECT r.code, r.status, p.code AS project_code FROM budget_revision r JOIN project_budget b ON b.id = r.budget_id
       JOIN project p ON p.id = b.project_id WHERE r.status IN ('created','submitted') ${pf}`, params)).rows;
  for (const x of rev) alerts.push({ type: 'budget', level: 'amber', message: `Điều chỉnh ${x.code} (${x.project_code}) ${x.status === 'created' ? 'chờ submit' : 'chờ duyệt'}` });
  const pendBudgets = (await query(
    `SELECT b.code, p.code AS project_code FROM project_budget b JOIN project p ON p.id = b.project_id WHERE b.status = 'submitted' ${pf}`, params)).rows;
  for (const x of pendBudgets) alerts.push({ type: 'budget', level: 'amber', message: `Ngân sách ${x.code} (${x.project_code}) chờ duyệt` });
  const issues = (await query(
    `SELECT p.code AS project_code, count(*) AS n FROM quality_issue qi JOIN wbs_task t ON t.id = qi.task_id
       JOIN project p ON p.id = t.project_id WHERE qi.status = 'open' ${pf} GROUP BY p.code`, params)).rows;
  for (const x of issues) alerts.push({ type: 'quality', level: 'red', message: `${x.project_code}: ${x.n} lỗi chất lượng cần xử lý` });
  const over = (await query(
    `SELECT p.code AS project_code, v.transaction_type, v.category, v.total_budget, v.actual_amount FROM v_budget_line v
       JOIN project_budget b ON b.id = v.budget_id JOIN project p ON p.id = b.project_id
      WHERE b.status = 'approved' AND v.transaction_type <> 'revenue' AND v.actual_amount > v.total_budget ${pf}`, params)).rows;
  for (const x of over) alerts.push({ type: 'cost', level: 'red', message: `${x.project_code}: vượt ngân sách ${x.transaction_type}/${x.category} (${x.actual_amount} / ${x.total_budget})` });
  if (kpi.delayed_tasks) alerts.push({ type: 'schedule', level: 'amber', message: `${kpi.delayed_tasks} task đang chậm tiến độ` });
  if (kpi.overdue_tasks) alerts.push({ type: 'schedule', level: 'red', message: `${kpi.overdue_tasks} task quá hạn chưa hoàn thành` });
  const quotes = (await query(`SELECT count(*) AS n FROM quotation WHERE status = 'submitted'`)).rows[0].n;
  if (!projectId && quotes) alerts.push({ type: 'quotation', level: 'amber', message: `${quotes} hồ sơ thầu chờ phê duyệt` });

  return { kpi, projects, cost_analysis: costAnalysis, cost_recognition: monthly, cash_position: cashPosition, invoices, alerts };
}

r.get('/dashboard', async (req, res) => {
  const q = parse(z.object({ project_id: id.optional() }), req.query);
  res.json(await dashboard(q.project_id));
});

r.get('/cost-analysis.csv', async (req, res) => {
  const q = parse(z.object({ project_id: id.optional() }), req.query);
  const d = await dashboard(q.project_id);
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [['Mã dự án', 'Tên dự án', 'Trạng thái', '% hoàn thành', 'Ngân sách', 'Chi phí thực tế', 'Chênh lệch', 'Doanh thu', 'Lãi gộp'].map(esc).join(',')];
  for (const p of d.projects) {
    lines.push([p.code, p.name, p.status, p.percent_complete, p.budget, p.actual_cost, p.variance, p.revenue, p.margin].map(esc).join(','));
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="bao-cao-du-an.csv"');
  res.send('﻿' + lines.join('\r\n'));
});

export default r;
