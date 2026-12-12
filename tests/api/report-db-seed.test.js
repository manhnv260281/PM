import { describe, it, expect } from 'vitest';
import { pm, approver } from '../helpers.js';
import { query } from '../../src/db.js';

async function projectByCode(code) {
  return (await query('SELECT * FROM project WHERE code = $1', [code])).rows[0];
}

describe('Báo cáo phục vụ lãnh đạo', () => {
  it('IT-RPT-01 | Dashboard toàn công ty trả đủ các khối KPI, chi phí, dòng tiền, hóa đơn, cảnh báo', async () => {
    const c = await pm();
    const r = await c.get('/reports/dashboard');
    expect(r.status).toBe(200);
    expect(Object.keys(r.body).sort()).toEqual(['alerts', 'cash_position', 'cost_analysis', 'cost_recognition', 'invoices', 'kpi', 'projects']);
    expect(r.body.cost_analysis.map((x) => x.transaction_type)).toEqual(['hour', 'item', 'expense', 'revenue']);
  });
  it('IT-RPT-02 | Dashboard dự án DATM-000003 (dữ liệu demo): chi phí thực tế, doanh thu, cảnh báo chất lượng', async () => {
    const p = await projectByCode('DATM-000003');
    const c = await pm();
    const d = (await c.get(`/reports/dashboard?project_id=${p.id}`)).body;
    expect(d.projects).toHaveLength(1);
    expect(d.projects[0]).toMatchObject({ actual_cost: 125880000, revenue: 200000000, margin: 74120000 });
    const item = d.cost_analysis.find((x) => x.transaction_type === 'item');
    expect(item).toMatchObject({ budget: 100000000, actual: 95000000, used_pct: 95 });
    expect(d.alerts.some((a) => a.type === 'quality' && /2 lỗi/.test(a.message))).toBe(true);
    expect(d.invoices.map((x) => [x.description, x.invoice_status])).toEqual([['TT lần 1', 'invoiced'], ['TT lần 2', 'pending']]);
  });
  it('IT-RPT-03 | Dòng tiền lũy kế theo tháng = doanh thu - chi phí', async () => {
    const p = await projectByCode('DATM-000003');
    const c = await pm();
    const d = (await c.get(`/reports/dashboard?project_id=${p.id}`)).body;
    const last = d.cash_position.at(-1);
    expect(last.cumulative).toBe(200000000 - 125880000);
  });
  it('IT-RPT-04 | Xuất báo cáo CSV (UTF-8 BOM, có tiêu đề tiếng Việt)', async () => {
    const c = await pm();
    const r = await c.get('/reports/cost-analysis.csv');
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toMatch(/text\/csv/);
    expect(r.text.charCodeAt(0)).toBe(0xfeff);
    expect(r.text).toContain('Mã dự án');
    expect(r.text).toContain('DATM-000003');
  });
  it('IT-RPT-05 | Cảnh báo điều chỉnh ngân sách chờ submit (DATM-000007)', async () => {
    const c = await pm();
    const d = (await c.get('/reports/dashboard')).body;
    expect(d.alerts.some((a) => a.type === 'budget' && a.message.includes('DATM-000007'))).toBe(true);
  });
});

describe('Ràng buộc CSDL PostgreSQL', () => {
  it('IT-DB-01 | Có đủ các bảng nghiệp vụ chính, view v_budget_line và bảng schema_migrations', async () => {
    const { rows } = await query(`SELECT table_name, table_type FROM information_schema.tables WHERE table_schema = 'public'`);
    const tables = rows.filter((r) => r.table_type === 'BASE TABLE').map((r) => r.table_name);
    expect(tables).toEqual(expect.arrayContaining(['project', 'wbs_task', 'task_dependency', 'resource_assignment', 'project_forecast',
      'project_budget', 'budget_line', 'budget_revision', 'budget_revision_line', 'project_transaction', 'quotation', 'quotation_line',
      'project_contract', 'quality_issue', 'progress_update', 'workflow_history', 'number_sequence', 'schema_migrations']));
    expect(rows.some((r) => r.table_name === 'v_budget_line' && r.table_type === 'VIEW')).toBe(true);
  });
  it('IT-DB-02 | CHECK: % hoàn thành ngoài 0-100 bị CSDL từ chối', async () => {
    const t = (await query('SELECT id FROM wbs_task LIMIT 1')).rows[0];
    await expect(query('UPDATE wbs_task SET percent_complete = 101 WHERE id = $1', [t.id])).rejects.toThrow(/check constraint/);
  });
  it('IT-DB-03 | CHECK: task completed phải có 100% (ràng buộc mức CSDL)', async () => {
    const t = (await query(`SELECT id FROM wbs_task WHERE status <> 'completed' LIMIT 1`)).rows[0];
    await expect(query(`UPDATE wbs_task SET status = 'completed', percent_complete = 50 WHERE id = $1`, [t.id])).rejects.toThrow(/check constraint/);
  });
  it('IT-DB-04 | CHECK: ngày kết thúc task < ngày bắt đầu bị từ chối', async () => {
    const t = (await query('SELECT id FROM wbs_task LIMIT 1')).rows[0];
    await expect(query(`UPDATE wbs_task SET finish_date = start_date - 1 WHERE id = $1`, [t.id])).rejects.toThrow(/check constraint/);
  });
  it('IT-DB-05 | FK: không xóa được khách hàng đang có hồ sơ thầu', async () => {
    await expect(query(`DELETE FROM customer WHERE account = 'KH-000000001'`)).rejects.toThrow(/foreign key/);
  });
  it('IT-DB-06 | UNIQUE: mã WBS không trùng trong cùng dự án (ràng buộc deferrable)', async () => {
    const t = (await query(`SELECT project_id FROM wbs_task GROUP BY project_id HAVING count(*) > 1 LIMIT 1`)).rows[0];
    await expect(query(`UPDATE wbs_task SET wbs_code = '1' WHERE project_id = $1`, [t.project_id])).rejects.toThrow(/duplicate key|unique/);
  });
  it('IT-DB-07 | Dự báo vật tư bắt buộc item_id (CHECK)', async () => {
    const p = await projectByCode('DATM-000003');
    await expect(query(`INSERT INTO project_forecast(transaction_code, forecast_model, project_id, transaction_type, project_date, category)
                        VALUES ('X-1','01',$1,'item','2027-01-01','CP006')`, [p.id])).rejects.toThrow(/check constraint/);
  });
  it('IT-DB-08 | Cấp số chứng từ đồng thời không trùng (10 hồ sơ thầu tạo song song)', async () => {
    const c = await pm();
    const cust = (await query(`SELECT id FROM customer LIMIT 1`)).rows[0].id;
    const res = await Promise.all(Array.from({ length: 10 }, (_, i) => c.post('/quotations', { name: 'Song song ' + i, customer_id: cust })));
    const codes = res.map((r) => r.body.code);
    expect(res.every((r) => r.status === 201)).toBe(true);
    expect(new Set(codes).size).toBe(10);
  });
});

describe('Dữ liệu test (seed) bám theo prototype', () => {
  it('IT-SEED-01 | Hồ sơ thầu BG-000012 "Dự án xây dựng - Thương mại" đã xác nhận và chuyển thành DATM-000002 / MHD-00000001', async () => {
    const q = (await query(`SELECT q.*, p.code AS project_code FROM quotation q LEFT JOIN project p ON p.id = q.project_id WHERE q.code = 'BG-000012'`)).rows[0];
    expect(q).toMatchObject({ name: 'Dự án xây dựng - Thương mại', status: 'confirmed', project_code: 'DATM-000002' });
    const ct = (await query(`SELECT code FROM project_contract WHERE quotation_id = $1`, [q.id])).rows[0];
    expect(ct.code).toBe('MHD-00000001');
  });
  it('IT-SEED-02 | Cây dự án DAĐT-000001 có 3 dự án phụ -01, -02, -03', async () => {
    const rows = (await query(`SELECT code FROM project WHERE parent_id = (SELECT id FROM project WHERE code = 'DAĐT-000001') ORDER BY code`)).rows;
    expect(rows.map((r) => r.code)).toEqual(['DAĐT-000001-01', 'DAĐT-000001-02', 'DAĐT-000001-03']);
  });
  it('IT-SEED-03 | WBS DAĐT-000001-03 khớp prototype: 1 Mời thầu 56h/7d; 2 Thi công 320h/27d; 2.1 104h/13d; 2.2 216h/27d', async () => {
    const rows = (await query(`SELECT wbs_code, name, effort_hours, duration_days FROM wbs_task
       WHERE project_id = (SELECT id FROM project WHERE code = 'DAĐT-000001-03') ORDER BY sort_order`)).rows;
    expect(rows.map((r) => [r.wbs_code, r.name, r.effort_hours, r.duration_days])).toEqual([
      ['1', 'Mời thầu', 56, 7], ['2', 'Thi công', 320, 27], ['2.1', 'Thuê nhân công ngoài', 104, 13], ['2.2', 'Tự thi công', 216, 27]]);
  });
  it('IT-SEED-04 | Ngân sách DATM-000003 đã duyệt bởi quandh3; mốc doanh thu TT lần 1 = 200.000.000, TT lần 2 = 300.000.000', async () => {
    const p = await projectByCode('DATM-000003');
    const c = await approver();
    const b = (await c.get(`/projects/${p.id}/budget`)).body;
    expect(b).toMatchObject({ status: 'approved', approved_by_username: 'quandh3' });
    const f = (await c.get(`/projects/${p.id}/forecasts?type=on_account`)).body;
    expect(f.map((x) => [x.description, x.sales_price])).toEqual([['TT lần 1', 200000000], ['TT lần 2', 300000000]]);
  });
  it('IT-SEED-05 | DATM-000007: ngân sách 13.200.000 và điều chỉnh chờ submit 23.200.000 (mới 36.400.000)', async () => {
    const p = await projectByCode('DATM-000007');
    const c = await pm();
    const b = (await c.get(`/projects/${p.id}/budget`)).body;
    expect(b.totals.total_budget).toBe(13200000);
    const rev = (await c.get(`/revisions/${b.revisions[0].id}`)).body;
    expect(rev.status).toBe('created');
    expect(rev.totals).toEqual({ previous_approved: 13200000, revision: 23200000, new_total: 36400000 });
  });
  it('IT-SEED-06 | 4 tài khoản với 4 vai trò: admin, pm, approver, staff', async () => {
    const rows = (await query('SELECT role FROM app_user ORDER BY role')).rows;
    expect(rows.map((r) => r.role)).toEqual(['admin', 'approver', 'pm', 'staff']);
  });
});
