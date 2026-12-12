import { describe, it, expect } from 'vitest';
import { pm, approver, staff, newProject, newTask, projectWithBudget, itemId, workerId } from '../helpers.js';

const LINES = [
  { transaction_type: 'hour', category: 'CP001', original_amount: 1200000 },
  { transaction_type: 'expense', category: 'CP019', original_amount: 2000000 },
  { transaction_type: 'item', category: 'CP006', original_amount: 10000000 },
];

describe('Lập & duyệt ngân sách', () => {
  it('IT-BUD-01 | Tạo ngân sách từ dự báo: gộp theo loại + nhóm chi phí, mốc doanh thu thành dòng revenue', async () => {
    const p = await newProject();
    const c = await pm();
    await c.post(`/projects/${p.id}/forecasts`, { transaction_type: 'hour', project_date: '2027-01-10', category: 'CP001', quantity: 10, cost_price: 120000 });
    await c.post(`/projects/${p.id}/forecasts`, { transaction_type: 'item', project_date: '2027-01-10', item_id: await itemId('MCT00002'), quantity: 1 });
    await c.post(`/projects/${p.id}/forecasts`, { transaction_type: 'expense', project_date: '2027-01-10', category: 'CP040', cost_price: 300000 });
    await c.post(`/projects/${p.id}/forecasts`, { transaction_type: 'expense', project_date: '2027-01-20', category: 'CP040', cost_price: 200000 });
    await c.post(`/projects/${p.id}/forecasts`, { transaction_type: 'on_account', project_date: '2027-06-30', description: 'TT1', sales_price: 500000000 });
    const r = await c.post(`/projects/${p.id}/budget`, { description: 'NS', original_model: '01' });
    expect(r.status).toBe(201);
    expect(r.body.code).toMatch(/^NS-\d{6}$/);
    expect(r.body.status).toBe('draft');
    const m = Object.fromEntries(r.body.lines.map((l) => [`${l.transaction_type}/${l.category ?? ''}`, l.original_amount]));
    expect(m).toEqual({ 'hour/CP001': 1200000, 'item/CP006': 100000000, 'expense/CP040': 500000, 'revenue/': 500000000 });
    expect(r.body.totals.original).toBe(101700000);
  });
  it('IT-BUD-02 | Mỗi dự án chỉ có 1 ngân sách → tạo lần 2: 422', async () => {
    const { project } = await projectWithBudget(LINES);
    const c = await pm();
    expect((await c.post(`/projects/${project.id}/budget`, {})).status).toBe(422);
  });
  it('IT-BUD-03 | Gửi duyệt ngân sách rỗng → 422', async () => {
    const p = await newProject();
    const c = await pm();
    const b = (await c.post(`/projects/${p.id}/budget`, {})).body;
    expect((await c.post(`/budgets/${b.id}/submit`, {})).status).toBe(422);
  });
  it('IT-BUD-04 | Quy trình: draft → submitted → approved (người duyệt), ghi người duyệt & lịch sử', async () => {
    const p = await newProject();
    const c = await pm();
    const a = await approver();
    const b = (await c.post(`/projects/${p.id}/budget`, { import_from_forecast: false, lines: LINES })).body;
    expect((await c.post(`/budgets/${b.id}/submit`, {})).body.status).toBe('submitted');
    expect((await c.post(`/budgets/${b.id}/approve`, {})).status).toBe(403);
    const r = await a.post(`/budgets/${b.id}/approve`, { comment: 'OK' });
    expect(r.body.status).toBe('approved');
    expect(r.body.approved_by_username).toBe('quandh3');
    expect(r.body.latest_action).toMatchObject({ action: 'approve', username: 'quandh3' });
    expect(r.body.totals.total_budget).toBe(13200000);
  });
  it('IT-BUD-05 | Dự án cấu hình "hệ thống tự duyệt" → submit chuyển thẳng approved', async () => {
    const p = await newProject({ budget_auto_approve: true });
    const c = await pm();
    const b = (await c.post(`/projects/${p.id}/budget`, { import_from_forecast: false, lines: LINES })).body;
    const r = await c.post(`/budgets/${b.id}/submit`, {});
    expect(r.body.status).toBe('approved');
    expect(r.body.history[0].action).toBe('auto_approve');
  });
  it('IT-BUD-06 | Từ chối ngân sách bắt buộc lý do; sau khi từ chối được sửa dòng và gửi lại', async () => {
    const p = await newProject();
    const c = await pm();
    const a = await approver();
    const b = (await c.post(`/projects/${p.id}/budget`, { import_from_forecast: false, lines: LINES })).body;
    await c.post(`/budgets/${b.id}/submit`, {});
    expect((await a.post(`/budgets/${b.id}/reject`, {})).status).toBe(422);
    expect((await a.post(`/budgets/${b.id}/reject`, { comment: 'Thiếu chi phí máy' })).body.status).toBe('rejected');
    const u = await c.put(`/budgets/${b.id}/lines`, { lines: [...LINES, { transaction_type: 'expense', category: 'CP030', original_amount: 500000 }] });
    expect(u.body.totals.original).toBe(13700000);
    expect((await c.post(`/budgets/${b.id}/submit`, {})).body.status).toBe('submitted');
  });
  it('IT-BUD-07 | Sửa dòng ngân sách đã duyệt → 422', async () => {
    const { budget } = await projectWithBudget(LINES);
    const c = await pm();
    expect((await c.put(`/budgets/${budget.id}/lines`, { lines: LINES })).status).toBe(422);
  });
  it('IT-BUD-08 | Dòng ngân sách sai loại nhóm chi phí → 422', async () => {
    const p = await newProject();
    const c = await pm();
    const r = await c.post(`/projects/${p.id}/budget`, { import_from_forecast: false, lines: [{ transaction_type: 'hour', category: 'CP006', original_amount: 1 }] });
    expect(r.status).toBe(422);
  });
  it('IT-BUD-09 | Duyệt ngân sách chưa gửi duyệt → 422', async () => {
    const p = await newProject();
    const c = await pm();
    const a = await approver();
    const b = (await c.post(`/projects/${p.id}/budget`, { import_from_forecast: false, lines: LINES })).body;
    expect((await a.post(`/budgets/${b.id}/approve`, {})).status).toBe(422);
  });
});

describe('Điều chỉnh ngân sách (revision)', () => {
  const REV = [
    { transaction_type: 'hour', category: 'CP001', revision_amount: 1200000 },
    { transaction_type: 'expense', category: 'CP019', revision_amount: 2000000 },
    { transaction_type: 'item', category: 'CP006', revision_amount: 20000000 },
  ];
  it('IT-REVS-01 | Tạo điều chỉnh giống prototype: trước 13.200.000, điều chỉnh 23.200.000, mới 36.400.000', async () => {
    const { budget } = await projectWithBudget(LINES);
    const c = await pm();
    const r = await c.post(`/budgets/${budget.id}/revisions`, { description: 'Phát sinh', requester_type: 'customer', lines: REV });
    expect(r.status).toBe(201);
    expect(r.body.code).toMatch(/^NSĐC-\d{5}$/);
    expect(r.body.totals).toEqual({ previous_approved: 13200000, revision: 23200000, new_total: 36400000 });
    expect(r.body.status).toBe('created');
  });
  it('IT-REVS-02 | Điều chỉnh khi ngân sách chưa duyệt → 422', async () => {
    const p = await newProject();
    const c = await pm();
    const b = (await c.post(`/projects/${p.id}/budget`, { import_from_forecast: false, lines: LINES })).body;
    expect((await c.post(`/budgets/${b.id}/revisions`, { lines: REV })).status).toBe(422);
  });
  it('IT-REVS-03 | Submit → unapproved revisions tăng; duyệt → approved revisions, tổng ngân sách mới 36.400.000', async () => {
    const { budget } = await projectWithBudget(LINES);
    const c = await pm();
    const a = await approver();
    const rev = (await c.post(`/budgets/${budget.id}/revisions`, { lines: REV })).body;
    await c.post(`/revisions/${rev.id}/submit`, { comment: 'Duyệt ngân sách điều chỉnh' }).expect(200);
    let b = (await c.get(`/budgets/${budget.id}`)).body;
    expect(b.totals.unapproved_revisions).toBe(23200000);
    expect(b.totals.total_budget).toBe(13200000);
    const r = await a.post(`/revisions/${rev.id}/approve`, {});
    expect(r.body.status).toBe('approved');
    b = (await c.get(`/budgets/${budget.id}`)).body;
    expect(b.totals).toMatchObject({ approved_revisions: 23200000, unapproved_revisions: 0, total_budget: 36400000 });
  });
  it('IT-REVS-04 | Từ chối điều chỉnh → hoàn lại unapproved revisions, ngân sách không đổi', async () => {
    const { budget } = await projectWithBudget(LINES);
    const c = await pm();
    const a = await approver();
    const rev = (await c.post(`/budgets/${budget.id}/revisions`, { lines: REV })).body;
    await c.post(`/revisions/${rev.id}/submit`, {});
    expect((await a.post(`/revisions/${rev.id}/reject`, {})).status).toBe(422);
    await a.post(`/revisions/${rev.id}/reject`, { comment: 'Không đủ căn cứ' }).expect(200);
    const b = (await c.get(`/budgets/${budget.id}`)).body;
    expect(b.totals).toMatchObject({ approved_revisions: 0, unapproved_revisions: 0, total_budget: 13200000 });
  });
  it('IT-REVS-05 | Điều chỉnh giảm vượt ngân sách hiện có → 422', async () => {
    const { budget } = await projectWithBudget(LINES);
    const c = await pm();
    const r = await c.post(`/budgets/${budget.id}/revisions`, { lines: [{ transaction_type: 'hour', category: 'CP001', revision_amount: -1500000 }] });
    expect(r.status).toBe(422);
  });
  it('IT-REVS-06 | Đang có điều chỉnh chưa hoàn tất → không tạo thêm (422)', async () => {
    const { budget } = await projectWithBudget(LINES);
    const c = await pm();
    await c.post(`/budgets/${budget.id}/revisions`, { lines: REV }).expect(201);
    expect((await c.post(`/budgets/${budget.id}/revisions`, { lines: REV })).status).toBe(422);
  });
  it('IT-REVS-07 | Điều chỉnh thêm nhóm chi phí mới (CP030) → khi duyệt tạo dòng ngân sách mới', async () => {
    const { budget } = await projectWithBudget(LINES);
    const c = await pm();
    const a = await approver();
    const rev = (await c.post(`/budgets/${budget.id}/revisions`, { lines: [{ transaction_type: 'expense', category: 'CP030', revision_amount: 700000 }] })).body;
    expect(rev.lines[0].previous_amount).toBe(0);
    await c.post(`/revisions/${rev.id}/submit`, {});
    await a.post(`/revisions/${rev.id}/approve`, {});
    const b = (await c.get(`/budgets/${budget.id}`)).body;
    const l = b.lines.find((x) => x.category === 'CP030');
    expect(l).toMatchObject({ original_amount: 0, approved_revisions: 700000, total_budget: 700000 });
  });
  it('IT-REVS-08 | Sửa/xóa điều chỉnh đã submit → 422; điều chỉnh created sửa & xóa được', async () => {
    const { budget } = await projectWithBudget(LINES);
    const c = await pm();
    const rev = (await c.post(`/budgets/${budget.id}/revisions`, { lines: REV })).body;
    const u = await c.put(`/revisions/${rev.id}`, { description: 'Sửa', lines: [{ transaction_type: 'hour', category: 'CP001', revision_amount: 500000 }] });
    expect(u.body.totals.revision).toBe(500000);
    await c.post(`/revisions/${rev.id}/submit`, {});
    expect((await c.put(`/revisions/${rev.id}`, { description: 'x' })).status).toBe(422);
    expect((await c.del(`/revisions/${rev.id}`)).status).toBe(422);
  });
  it('IT-REVS-09 | Dòng điều chỉnh giá trị 0 → 400', async () => {
    const { budget } = await projectWithBudget(LINES);
    const c = await pm();
    expect((await c.post(`/budgets/${budget.id}/revisions`, { lines: [{ transaction_type: 'hour', category: 'CP001', revision_amount: 0 }] })).status).toBe(400);
  });
  it('IT-REVS-10 | Dự án tự duyệt: submit điều chỉnh → approved ngay', async () => {
    const { budget } = await projectWithBudget(LINES, { budget_auto_approve: true });
    const c = await pm();
    const rev = (await c.post(`/budgets/${budget.id}/revisions`, { lines: REV })).body;
    const r = await c.post(`/revisions/${rev.id}/submit`, {});
    expect(r.body.status).toBe('approved');
    expect((await c.get(`/budgets/${budget.id}`)).body.totals.total_budget).toBe(36400000);
  });
});

describe('Chi phí thực tế & kiểm soát ngân sách', () => {
  async function started(lines, control) {
    const { project, budget } = await projectWithBudget(lines, { budget_control: control });
    const c = await pm();
    await c.post(`/projects/${project.id}/status`, { status: 'in_process' }).expect(200);
    return { project, budget };
  }
  it('IT-TRX-01 | Ghi nhận chi phí trong ngân sách → 201, không vượt', async () => {
    const { project } = await started(LINES, 'block');
    const c = await staff();
    const r = await c.post(`/projects/${project.id}/transactions`, { transaction_type: 'expense', category: 'CP019', trans_date: '2027-01-10', amount: 1500000 });
    expect(r.status).toBe(201);
    expect(r.body.over_budget).toBe(false);
    expect(r.body.code).toMatch(/^TT-\d{8}$/);
  });
  it('IT-TRX-02 | Chế độ "block": vượt ngân sách còn lại → 422 kèm số còn lại', async () => {
    const { project } = await started(LINES, 'block');
    const c = await staff();
    await c.post(`/projects/${project.id}/transactions`, { transaction_type: 'expense', category: 'CP019', trans_date: '2027-01-10', amount: 1500000 }).expect(201);
    const r = await c.post(`/projects/${project.id}/transactions`, { transaction_type: 'expense', category: 'CP019', trans_date: '2027-01-11', amount: 600000 });
    expect(r.status).toBe(422);
    expect(r.body.error.details.remaining).toBe(500000);
  });
  it('IT-TRX-03 | Chế độ "warn": vượt ngân sách → vẫn ghi nhận, đánh dấu over_budget + cảnh báo; báo cáo có cảnh báo vượt', async () => {
    const { project } = await started(LINES, 'warn');
    const c = await staff();
    const r = await c.post(`/projects/${project.id}/transactions`, { transaction_type: 'item', category: 'CP006', item_id: await itemId('MCT00001'), trans_date: '2027-01-10', quantity: 1 });
    expect(r.status).toBe(201);
    expect(r.body.amount).toBe(15500000);
    expect(r.body.over_budget).toBe(true);
    expect(r.body.warnings[0]).toMatch(/Vượt ngân sách/);
    const d = (await (await pm()).get(`/reports/dashboard?project_id=${project.id}`)).body;
    expect(d.alerts.some((a) => a.type === 'cost')).toBe(true);
  });
  it('IT-TRX-04 | Chi phí giờ công tự tính = số giờ x đơn giá nhân sự', async () => {
    const { project } = await started(LINES, 'warn');
    const c = await staff();
    const r = await c.post(`/projects/${project.id}/transactions`, { transaction_type: 'hour', category: 'CP001', trans_date: '2027-01-10', worker_id: await workerId('Bùi Văn Trung'), quantity: 8 });
    expect(r.body.amount).toBe(880000);
  });
  it('IT-TRX-05 | Chế độ "block" và nhóm chi phí không có trong ngân sách → 422', async () => {
    const { project } = await started(LINES, 'block');
    const c = await staff();
    const r = await c.post(`/projects/${project.id}/transactions`, { transaction_type: 'expense', category: 'CP030', trans_date: '2027-01-10', amount: 1 });
    expect(r.status).toBe(422);
  });
  it('IT-TRX-06 | Ngân sách điều chỉnh được duyệt làm tăng hạn mức chi', async () => {
    const { project, budget } = await started(LINES, 'block');
    const c = await pm();
    const a = await approver();
    const s = await staff();
    expect((await s.post(`/projects/${project.id}/transactions`, { transaction_type: 'expense', category: 'CP019', trans_date: '2027-01-10', amount: 3000000 })).status).toBe(422);
    const rev = (await c.post(`/budgets/${budget.id}/revisions`, { lines: [{ transaction_type: 'expense', category: 'CP019', revision_amount: 2000000 }] })).body;
    await c.post(`/revisions/${rev.id}/submit`, {});
    await a.post(`/revisions/${rev.id}/approve`, {});
    expect((await s.post(`/projects/${project.id}/transactions`, { transaction_type: 'expense', category: 'CP019', trans_date: '2027-01-10', amount: 3000000 })).status).toBe(201);
  });
  it('IT-TRX-07 | Dự án chưa triển khai (created) không ghi nhận chi phí → 422', async () => {
    const { project } = await projectWithBudget(LINES);
    const c = await staff();
    expect((await c.post(`/projects/${project.id}/transactions`, { transaction_type: 'expense', category: 'CP019', trans_date: '2027-01-10', amount: 1 })).status).toBe(422);
  });
  it('IT-TRX-08 | Không có ngân sách duyệt + chế độ "warn" → ghi nhận kèm cảnh báo', async () => {
    const p = await newProject({ budget_control: 'warn' });
    const c = await pm();
    await c.post(`/projects/${p.id}/status`, { status: 'in_process' });
    const r = await c.post(`/projects/${p.id}/transactions`, { transaction_type: 'expense', category: 'CP040', trans_date: '2027-01-10', amount: 100 });
    expect(r.status).toBe(201);
    expect(r.body.warnings[0]).toMatch(/chưa có ngân sách/);
  });
  it('IT-TRX-09 | Không xóa được task đã phát sinh chi phí', async () => {
    const { project } = await started(LINES, 'warn');
    const t = await newTask(project.id, { name: 'T' });
    const c = await pm();
    await c.post(`/projects/${project.id}/transactions`, { transaction_type: 'expense', category: 'CP019', task_id: t.id, trans_date: '2027-01-10', amount: 100 }).expect(201);
    expect((await c.del(`/tasks/${t.id}`)).status).toBe(422);
  });
});
