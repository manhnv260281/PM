import { describe, it, expect } from 'vitest';
import { pm, approver, staff, customerId, newProject, newTask, uid } from '../helpers.js';

describe('Hợp đồng & dự án', () => {
  it('IT-CT-01 | Tạo hợp đồng dự án → mã MHD-xxxxxxxx', async () => {
    const c = await pm();
    const r = await c.post('/contracts', { name: 'HĐ thi công', customer_id: await customerId(), contract_value: 1e9, sign_date: '2027-01-02' });
    expect(r.status).toBe(201);
    expect(r.body.code).toMatch(/^MHD-\d{8}$/);
  });
  it('IT-CT-02 | Hợp đồng có ngày kết thúc trước ngày bắt đầu → 400', async () => {
    const c = await pm();
    const r = await c.post('/contracts', { name: 'HĐ', customer_id: await customerId(), start_date: '2027-05-01', end_date: '2027-01-01' });
    expect(r.status).toBe(400);
  });
  it('IT-PRJ-01 | Tạo dự án TM tự sinh mã DATM-xxxxxx; dự án NB sinh mã DAĐT-xxxxxx', async () => {
    const p1 = await newProject();
    expect(p1.code).toMatch(/^DATM-\d{6}$/);
    const p2 = await newProject({ project_group: 'NB', project_type: 'investment', customer_id: null });
    expect(p2.code).toMatch(/^DAĐT-\d{6}$/);
  });
  it('IT-PRJ-02 | Dự án thương mại không có khách hàng → 422', async () => {
    const c = await pm();
    const r = await c.post('/projects', { name: 'X', project_type: 'fixed_price', project_group: 'TM', start_date: '2027-01-01' });
    expect(r.status).toBe(422);
  });
  it('IT-PRJ-03 | Ngày kết thúc trước ngày bắt đầu → 400', async () => {
    const c = await pm();
    const r = await c.post('/projects', { name: 'X', project_type: 'internal', project_group: 'NB', start_date: '2027-05-01', end_date: '2027-01-01' });
    expect(r.status).toBe(400);
  });
  it('IT-PRJ-04 | Trùng mã dự án nhập tay → 409', async () => {
    const code = 'DATM-T' + uid().slice(-5);
    await newProject({ code });
    const c = await pm();
    const r = await c.post('/projects', { code, name: 'X', project_type: 'fixed_price', project_group: 'TM', customer_id: await customerId(), start_date: '2027-01-01' });
    expect(r.status).toBe(409);
  });
  it('IT-PRJ-05 | Khách hàng dự án khác khách hàng hợp đồng → 422', async () => {
    const c = await pm();
    const ct = (await c.post('/contracts', { name: 'HĐ', customer_id: await customerId('KH-000000002') })).body;
    const r = await c.post('/projects', { name: 'X', project_type: 'fixed_price', project_group: 'TM', contract_id: ct.id, customer_id: await customerId('KH-000000001'), start_date: '2027-01-01' });
    expect(r.status).toBe(422);
  });
  it('IT-PRJ-06 | Tạo dự án phụ: mã cha + "-01", "-02"; dự án cha thành header', async () => {
    const c = await pm();
    const parent = await newProject({ project_group: 'NB', project_type: 'investment', customer_id: null });
    const s1 = (await c.post(`/projects/${parent.id}/subprojects`, { name: 'GĐ 01' })).body;
    const s2 = (await c.post(`/projects/${parent.id}/subprojects`, { name: 'GĐ 02' })).body;
    expect(s1.code).toBe(parent.code + '-01');
    expect(s2.code).toBe(parent.code + '-02');
    expect(s1.parent_id).toBe(parent.id);
    const d = (await c.get(`/projects/${parent.id}`)).body;
    expect(d.is_header).toBe(true);
    expect(d.subprojects).toHaveLength(2);
  });
  it('IT-PRJ-07 | Sao chép dự án kèm WBS, phụ thuộc và dời ngày theo ngày bắt đầu mới', async () => {
    const c = await pm();
    const p = await newProject();
    const t1 = await newTask(p.id, { name: 'A', start_date: '2027-01-04', finish_date: '2027-01-09' });
    await newTask(p.id, { name: 'B', start_date: '2027-01-11', finish_date: '2027-01-16', predecessor_ids: [t1.id] });
    const cp = (await c.post(`/projects/${p.id}/copy`, { name: 'Bản sao', start_date: '2027-02-01' })).body;
    const { tasks } = (await c.get(`/projects/${cp.id}/tasks`)).body;
    expect(tasks.map((t) => [t.wbs_code, t.name, t.start_date])).toEqual([['1', 'A', '2027-02-01'], ['2', 'B', '2027-02-08']]);
    expect(tasks[1].predecessors).toBe('1');
  });
  it('IT-PRJ-08 | Chuyển trạng thái: created → finished (bỏ bước) → 422', async () => {
    const c = await pm();
    const p = await newProject();
    expect((await c.post(`/projects/${p.id}/status`, { status: 'finished' })).status).toBe(422);
  });
  it('IT-PRJ-09 | Kết thúc dự án khi còn task chưa hoàn thành → 422', async () => {
    const c = await pm();
    const p = await newProject();
    await newTask(p.id, { name: 'A' });
    await c.post(`/projects/${p.id}/status`, { status: 'in_process' }).expect(200);
    const r = await c.post(`/projects/${p.id}/status`, { status: 'finished' });
    expect(r.status).toBe(422);
  });
  it('IT-PRJ-10 | Đóng dự án hoàn chỉnh; sau khi đóng không được thêm task/sửa', async () => {
    const c = await pm();
    const p = await newProject();
    const t = await newTask(p.id, { name: 'A' });
    await c.post(`/tasks/${t.id}/complete`, {}).expect(200);
    await c.post(`/projects/${p.id}/status`, { status: 'finished' }).expect(200);
    await c.post(`/projects/${p.id}/status`, { status: 'closed' }).expect(200);
    expect((await c.post(`/projects/${p.id}/tasks`, { name: 'B', start_date: '2027-01-04', finish_date: '2027-01-05' })).status).toBe(422);
    expect((await c.put(`/projects/${p.id}`, { name: 'đổi tên' })).status).toBe(422);
  });
  it('IT-PRJ-11 | Không đóng được dự án còn lỗi chất lượng mở', async () => {
    const c = await pm();
    const p = await newProject();
    const t = await newTask(p.id, { name: 'A' });
    await c.post(`/tasks/${t.id}/complete`, {}).expect(200);
    await c.post(`/tasks/${t.id}/issues`, { title: 'Nứt tường' }).expect(201);
    await c.post(`/projects/${p.id}/status`, { status: 'finished' }).expect(200);
    const r = await c.post(`/projects/${p.id}/status`, { status: 'closed' });
    expect(r.status).toBe(422);
    expect(r.body.error.message).toMatch(/lỗi chất lượng/);
  });
  it('IT-PRJ-12 | Xóa dự án: có dự án phụ → 422; dự án trống → 204', async () => {
    const c = await pm();
    const parent = await newProject();
    await c.post(`/projects/${parent.id}/subprojects`, { name: 'Phụ' });
    expect((await c.del(`/projects/${parent.id}`)).status).toBe(422);
    const p = await newProject();
    expect((await c.del(`/projects/${p.id}`)).status).toBe(204);
  });
  it('IT-PRJ-13 | Cập nhật dự án (tên, kiểm soát ngân sách)', async () => {
    const c = await pm();
    const p = await newProject();
    const r = await c.put(`/projects/${p.id}`, { name: 'Tên mới', budget_control: 'block' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ name: 'Tên mới', budget_control: 'block', code: p.code });
  });
});

describe('WBS & task', () => {
  it('IT-WBS-01 | Tạo WBS giống prototype: tự tính duration/effort và roll-up task cha (320h, 27 ngày)', async () => {
    const p = await newProject({ start_date: '2015-06-23', end_date: '2015-12-31' });
    const t1 = await newTask(p.id, { name: 'Mời thầu', category: 'CP001', start_date: '2015-06-23', finish_date: '2015-06-30' });
    const t2 = await newTask(p.id, { name: 'Thi công', start_date: '2015-07-01', finish_date: '2015-07-01' });
    await newTask(p.id, { name: 'Thuê nhân công ngoài', parent_id: t2.id, category: 'CP055', start_date: '2015-07-01', finish_date: '2015-07-15', predecessor_ids: [t1.id] });
    await newTask(p.id, { name: 'Tự thi công', parent_id: t2.id, category: 'CP001', start_date: '2015-07-01', finish_date: '2015-07-31', predecessor_ids: [t1.id] });
    const c = await pm();
    const { tasks } = (await c.get(`/projects/${p.id}/tasks`)).body;
    expect(tasks.map((t) => [t.wbs_code, t.duration_days, t.effort_hours])).toEqual([
      ['1', 7, 56], ['2', 27, 320], ['2.1', 13, 104], ['2.2', 27, 216],
    ]);
    expect(tasks[0].activity_number).toMatch(/^TLC-\d{6}$/);
  });
  it('IT-WBS-02 | Ngày kết thúc trước ngày bắt đầu → 400', async () => {
    const p = await newProject();
    const c = await pm();
    const r = await c.post(`/projects/${p.id}/tasks`, { name: 'X', start_date: '2027-02-01', finish_date: '2027-01-01' });
    expect(r.status).toBe(400);
  });
  it('IT-WBS-03 | Task bắt đầu trước ngày bắt đầu dự án → 422', async () => {
    const p = await newProject();
    const c = await pm();
    const r = await c.post(`/projects/${p.id}/tasks`, { name: 'X', start_date: '2026-12-01', finish_date: '2027-01-10' });
    expect(r.status).toBe(422);
  });
  it('IT-WBS-04 | Phụ thuộc vòng lặp A→B, B→A → 422', async () => {
    const p = await newProject();
    const a = await newTask(p.id, { name: 'A' });
    const b = await newTask(p.id, { name: 'B', predecessor_ids: [a.id] });
    const c = await pm();
    const r = await c.put(`/tasks/${a.id}`, { predecessor_ids: [b.id] });
    expect(r.status).toBe(422);
    expect(r.body.error.message).toMatch(/vòng lặp/);
  });
  it('IT-WBS-05 | Predecessor thuộc dự án khác → 422', async () => {
    const p1 = await newProject();
    const p2 = await newProject();
    const other = await newTask(p2.id, { name: 'Khác' });
    const c = await pm();
    const r = await c.post(`/projects/${p1.id}/tasks`, { name: 'X', start_date: '2027-01-04', finish_date: '2027-01-05', predecessor_ids: [other.id] });
    expect(r.status).toBe(422);
  });
  it('IT-WBS-06 | Báo lỗi lập lịch khi task bắt đầu trước predecessor kết thúc', async () => {
    const p = await newProject();
    const a = await newTask(p.id, { name: 'A', start_date: '2027-01-04', finish_date: '2027-01-15' });
    await newTask(p.id, { name: 'B', start_date: '2027-01-10', finish_date: '2027-01-20', predecessor_ids: [a.id] });
    const c = await pm();
    const r = (await c.get(`/projects/${p.id}/tasks`)).body;
    expect(r.scheduling_errors).toHaveLength(1);
    expect(r.scheduling_errors[0].type).toBe('PREDECESSOR');
  });
  it('IT-WBS-07 | Indent: task 2 thành con của task 1 (mã 1.1); Outdent: trở lại cấp 1', async () => {
    const p = await newProject();
    const a = await newTask(p.id, { name: 'A' });
    const b = await newTask(p.id, { name: 'B' });
    const c = await pm();
    const r1 = await c.post(`/tasks/${b.id}/indent`);
    expect(r1.body).toMatchObject({ parent_id: a.id, wbs_code: '1.1' });
    const r2 = await c.post(`/tasks/${b.id}/outdent`);
    expect(r2.body).toMatchObject({ parent_id: null, wbs_code: '2' });
  });
  it('IT-WBS-08 | Indent task đầu tiên (không có task phía trên) → 422', async () => {
    const p = await newProject();
    const a = await newTask(p.id, { name: 'A' });
    const c = await pm();
    expect((await c.post(`/tasks/${a.id}/indent`)).status).toBe(422);
  });
  it('IT-WBS-09 | Xóa task cha xóa luôn task con và đánh lại mã WBS', async () => {
    const p = await newProject();
    const a = await newTask(p.id, { name: 'A' });
    await newTask(p.id, { name: 'A1', parent_id: a.id });
    await newTask(p.id, { name: 'B' });
    const c = await pm();
    await c.del(`/tasks/${a.id}`).expect(204);
    const { tasks } = (await c.get(`/projects/${p.id}/tasks`)).body;
    expect(tasks.map((t) => [t.wbs_code, t.name])).toEqual([['1', 'B']]);
  });
  it('IT-WBS-10 | Sửa ngày task → tự tính lại duration & effort; effort nhập tay được giữ', async () => {
    const p = await newProject();
    const t = await newTask(p.id, { name: 'A', start_date: '2027-01-04', finish_date: '2027-01-09' });
    expect(t.effort_hours).toBe(48);
    const c = await pm();
    const r1 = await c.put(`/tasks/${t.id}`, { finish_date: '2027-01-16', num_resources: 2 });
    expect(r1.body).toMatchObject({ duration_days: 12, effort_hours: 192 });
    const r2 = await c.put(`/tasks/${t.id}`, { effort_hours: 150 });
    expect(r2.body.effort_hours).toBe(150);
  });
  it('IT-WBS-11 | Nhân viên (staff) không được sửa WBS → 403', async () => {
    const p = await newProject();
    const t = await newTask(p.id, { name: 'A' });
    const c = await staff();
    expect((await c.put(`/tasks/${t.id}`, { name: 'B' })).status).toBe(403);
  });
});

describe('Tiến độ & chất lượng', () => {
  it('IT-PRG-01 | Cập nhật 65% in_process → dự án tự chuyển in_process, ghi nhật ký tiến độ', async () => {
    const p = await newProject();
    const t = await newTask(p.id, { name: 'A' });
    const c = await staff();
    const r = await c.post(`/tasks/${t.id}/progress`, { status: 'in_process', percent_complete: 65 });
    expect(r.status).toBe(200);
    expect(r.body.remaining_effort).toBeCloseTo(48 * 0.35, 2);
    const pr = (await (await pm()).get(`/projects/${p.id}`)).body;
    expect(pr.status).toBe('in_process');
    expect((await c.get(`/tasks/${t.id}/progress`)).body).toHaveLength(1);
  });
  it('IT-PRG-02 | % hoàn thành > 100 → 400', async () => {
    const p = await newProject();
    const t = await newTask(p.id, { name: 'A' });
    const c = await staff();
    expect((await c.post(`/tasks/${t.id}/progress`, { status: 'in_process', percent_complete: 120 })).status).toBe(400);
  });
  it('IT-PRG-03 | Trạng thái completed nhưng % < 100 → 422; 100% tự chuyển completed', async () => {
    const p = await newProject();
    const t = await newTask(p.id, { name: 'A' });
    const c = await staff();
    expect((await c.post(`/tasks/${t.id}/progress`, { status: 'completed', percent_complete: 80 })).status).toBe(422);
    const r = await c.post(`/tasks/${t.id}/progress`, { status: 'in_process', percent_complete: 100 });
    expect(r.body).toMatchObject({ status: 'completed', remaining_effort: 0 });
    expect(r.body.actual_finish).toBeTruthy();
  });
  it('IT-PRG-04 | Cập nhật tiến độ trực tiếp cho task tổng hợp → 422', async () => {
    const p = await newProject();
    const a = await newTask(p.id, { name: 'A' });
    await newTask(p.id, { name: 'A1', parent_id: a.id });
    const c = await staff();
    expect((await c.post(`/tasks/${a.id}/progress`, { status: 'in_process', percent_complete: 10 })).status).toBe(422);
  });
  it('IT-PRG-05 | Roll-up tiến độ task cha theo effort con', async () => {
    const p = await newProject();
    const a = await newTask(p.id, { name: 'A' });
    const a1 = await newTask(p.id, { name: 'A1', parent_id: a.id, start_date: '2027-01-04', finish_date: '2027-01-04' }); // 8h
    const a2 = await newTask(p.id, { name: 'A2', parent_id: a.id, start_date: '2027-01-04', finish_date: '2027-01-06' }); // 24h
    const c = await staff();
    await c.post(`/tasks/${a1.id}/progress`, { status: 'completed', percent_complete: 100 });
    await c.post(`/tasks/${a2.id}/progress`, { status: 'in_process', percent_complete: 50 });
    const { tasks } = (await c.get(`/projects/${p.id}/tasks`)).body;
    const parent = tasks.find((t) => t.id === a.id);
    expect(parent.percent_complete).toBe(62.5);
    expect(parent.status).toBe('in_process');
    expect(parent.effort_hours).toBe(32);
  });
  it('IT-PRG-06 | Nghiệm thu "accepted" khi task chưa hoàn thành → 422', async () => {
    const p = await newProject();
    const t = await newTask(p.id, { name: 'A' });
    const c = await staff();
    expect((await c.post(`/tasks/${t.id}/progress`, { status: 'in_process', percent_complete: 50, inspection_result: 'accepted' })).status).toBe(422);
  });
  it('IT-PRG-07 | Ghi nhận lỗi chất lượng → task chuyển rework; nghiệm thu accepted khi còn lỗi → 422; khắc phục xong → accepted', async () => {
    const p = await newProject();
    const t = await newTask(p.id, { name: 'A' });
    const c = await staff();
    const i = (await c.post(`/tasks/${t.id}/issues`, { title: 'Bê tông rỗ', severity: 'high' })).body;
    const { tasks } = (await c.get(`/projects/${p.id}/tasks`)).body;
    expect(tasks[0]).toMatchObject({ inspection_result: 'rework', open_issues: 1 });
    expect((await c.post(`/tasks/${t.id}/progress`, { status: 'completed', percent_complete: 100, inspection_result: 'accepted' })).status).toBe(422);
    await c.post(`/issues/${i.id}/resolve`).expect(200);
    expect((await c.post(`/issues/${i.id}/resolve`)).status).toBe(422);
    const r = await c.post(`/tasks/${t.id}/progress`, { status: 'completed', percent_complete: 100, inspection_result: 'accepted' });
    expect(r.body.inspection_result).toBe('accepted');
  });
  it('IT-PRG-08 | Ngày hoàn thành thực tế trước ngày bắt đầu thực tế → 422', async () => {
    const p = await newProject();
    const t = await newTask(p.id, { name: 'A' });
    const c = await staff();
    const r = await c.post(`/tasks/${t.id}/progress`, { status: 'completed', percent_complete: 100, actual_start: '2027-01-10', actual_finish: '2027-01-05' });
    expect(r.status).toBe(422);
  });
  it('IT-PRG-09 | Người duyệt (approver) không được cập nhật tiến độ → 403', async () => {
    const p = await newProject();
    const t = await newTask(p.id, { name: 'A' });
    const c = await approver();
    expect((await c.post(`/tasks/${t.id}/progress`, { status: 'in_process', percent_complete: 10 })).status).toBe(403);
  });
});
