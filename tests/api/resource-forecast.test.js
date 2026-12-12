import { describe, it, expect } from 'vitest';
import { pm, staff, newProject, newTask, workerId, itemId, customerId } from '../helpers.js';

// Mỗi test dùng khoảng thời gian riêng để không ảnh hưởng lịch của nhau
describe('Phân bổ nguồn lực', () => {
  it('IT-RES-01 | Năng lực nhân sự 1 tuần (Thứ 2 - Thứ 7) = 48 giờ, chưa phân bổ → Available 100%', async () => {
    const c = await pm();
    const r = await c.get('/workers/availability?start=2028-01-03&end=2028-01-08');
    const w = r.body.find((x) => x.full_name === 'Lê Đức Thịnh');
    expect(w).toMatchObject({ capacity_hours: 48, available_hours: 48, status: 'available', percent_available: 100 });
    expect(w.periods).toHaveLength(1);
  });
  it('IT-RES-02 | Lọc nhân sự theo phòng ban', async () => {
    const c = await pm();
    const r = await c.get('/workers/availability?start=2028-01-03&end=2028-01-08&department=BP03.1');
    expect(r.body.map((x) => x.full_name).sort()).toEqual(['Bùi Anh Tuấn', 'Nghiêm Xuân Bắc']);
  });
  it('IT-RES-03 | Hard book mặc định = min(effort còn lại, giờ trống) và giảm khả dụng của nhân sự', async () => {
    const p = await newProject({ start_date: '2028-02-07' });
    const t = await newTask(p.id, { name: 'Đổ bê tông', start_date: '2028-02-07', finish_date: '2028-02-12', num_resources: 1 }); // 48h
    const c = await pm();
    const wid = await workerId('Trần Văn Hùng');
    const a = await c.post(`/tasks/${t.id}/assignments`, { worker_id: wid, booking_type: 'hard' });
    expect(a.status).toBe(201);
    expect(a.body.hours).toBe(48);
    const av = (await c.get(`/workers/availability?start=2028-02-07&end=2028-02-12&worker_id=${wid}`)).body[0];
    expect(av).toMatchObject({ hard_booked: 48, available_hours: 0, status: 'booked' });
  });
  it('IT-RES-04 | Hard book vượt năng lực (nhân sự đã kín lịch) → 422', async () => {
    const p = await newProject({ start_date: '2028-03-06' });
    const t1 = await newTask(p.id, { name: 'T1', start_date: '2028-03-06', finish_date: '2028-03-11' });
    const t2 = await newTask(p.id, { name: 'T2', start_date: '2028-03-06', finish_date: '2028-03-11' });
    const c = await pm();
    const wid = await workerId('Lê Đức Thịnh');
    await c.post(`/tasks/${t1.id}/assignments`, { worker_id: wid, booking_type: 'hard', hours: 40 }).expect(201);
    const r = await c.post(`/tasks/${t2.id}/assignments`, { worker_id: wid, booking_type: 'hard', hours: 20 });
    expect(r.status).toBe(422);
    expect(r.body.error.message).toMatch(/vượt năng lực/);
  });
  it('IT-RES-05 | Soft book vượt thời gian trống → cho phép nhưng trả cảnh báo', async () => {
    const p = await newProject({ start_date: '2028-04-03' });
    const t1 = await newTask(p.id, { name: 'T1', start_date: '2028-04-03', finish_date: '2028-04-08' });
    const t2 = await newTask(p.id, { name: 'T2', start_date: '2028-04-03', finish_date: '2028-04-08' });
    const c = await pm();
    const wid = await workerId('Nguyễn Thị Kim Thắm');
    await c.post(`/tasks/${t1.id}/assignments`, { worker_id: wid, booking_type: 'hard', hours: 40 }).expect(201);
    const r = await c.post(`/tasks/${t2.id}/assignments`, { worker_id: wid, booking_type: 'soft', hours: 20 });
    expect(r.status).toBe(201);
    expect(r.body.warnings[0]).toMatch(/Soft book vượt/);
  });
  it('IT-RES-06 | Số giờ phân bổ vượt effort của task → 422', async () => {
    const p = await newProject({ start_date: '2028-05-01' });
    const t = await newTask(p.id, { name: 'T', start_date: '2028-05-01', finish_date: '2028-05-01' }); // 8h
    const c = await pm();
    const r = await c.post(`/tasks/${t.id}/assignments`, { worker_id: await workerId('Bùi Văn Trung'), booking_type: 'soft', hours: 9 });
    expect(r.status).toBe(422);
  });
  it('IT-RES-07 | Phân bổ ngoài thời gian task → 422; trùng nhân sự trong cùng task → 422', async () => {
    const p = await newProject({ start_date: '2028-05-08' });
    const t = await newTask(p.id, { name: 'T', start_date: '2028-05-08', finish_date: '2028-05-13', num_resources: 2 });
    const c = await pm();
    const wid = await workerId('Bùi Văn Trung');
    expect((await c.post(`/tasks/${t.id}/assignments`, { worker_id: wid, start_date: '2028-05-01', end_date: '2028-05-09' })).status).toBe(422);
    await c.post(`/tasks/${t.id}/assignments`, { worker_id: wid, hours: 10 }).expect(201);
    expect((await c.post(`/tasks/${t.id}/assignments`, { worker_id: wid, hours: 10 })).status).toBe(422);
  });
  it('IT-RES-08 | Tự động phân bổ chọn đủ số nguồn lực, chia đều effort', async () => {
    const p = await newProject({ start_date: '2028-06-05' });
    const t = await newTask(p.id, { name: 'T', start_date: '2028-06-05', finish_date: '2028-06-10', num_resources: 2 }); // 96h
    const c = await pm();
    const r = await c.post(`/tasks/${t.id}/assign-auto`, { booking_type: 'hard', department: 'BP03.2' });
    expect(r.status).toBe(201);
    expect(r.body.assignments).toHaveLength(2);
    expect(r.body.assignments.map((a) => a.hours)).toEqual([48, 48]);
    expect(r.body.unassigned_hours).toBe(0);
    expect((await c.post(`/tasks/${t.id}/assign-auto`, {})).status).toBe(422);
  });
  it('IT-RES-09 | Hủy phân bổ → cancelled; hủy lần 2 → 422', async () => {
    const p = await newProject({ start_date: '2028-07-03' });
    const t = await newTask(p.id, { name: 'T', start_date: '2028-07-03', finish_date: '2028-07-08' });
    const c = await pm();
    const a = (await c.post(`/tasks/${t.id}/assignments`, { worker_id: await workerId('Mạc Hồng Linh'), hours: 8 })).body;
    expect((await c.post(`/assignments/${a.id}/cancel`)).body.status).toBe('cancelled');
    expect((await c.post(`/assignments/${a.id}/cancel`)).status).toBe(422);
  });
  it('IT-RES-10 | Chuyển soft book → hard book; hard book không đủ chỗ → 422', async () => {
    const p = await newProject({ start_date: '2028-08-07' });
    const t1 = await newTask(p.id, { name: 'T1', start_date: '2028-08-07', finish_date: '2028-08-12' });
    const t2 = await newTask(p.id, { name: 'T2', start_date: '2028-08-07', finish_date: '2028-08-12' });
    const c = await pm();
    const wid = await workerId('Đỗ Hoàng Quân');
    const s1 = (await c.post(`/tasks/${t1.id}/assignments`, { worker_id: wid, booking_type: 'soft', hours: 30 })).body;
    const s2 = (await c.post(`/tasks/${t2.id}/assignments`, { worker_id: wid, booking_type: 'soft', hours: 30 })).body;
    expect((await c.post(`/assignments/${s1.id}/harden`)).body.booking_type).toBe('hard');
    expect((await c.post(`/assignments/${s2.id}/harden`)).status).toBe(422);
  });
  it('IT-RES-11 | Phân bổ cho task tổng hợp → 422', async () => {
    const p = await newProject({ start_date: '2028-09-04' });
    const a = await newTask(p.id, { name: 'A', start_date: '2028-09-04', finish_date: '2028-09-09' });
    await newTask(p.id, { name: 'A1', parent_id: a.id, start_date: '2028-09-04', finish_date: '2028-09-09' });
    const c = await pm();
    expect((await c.post(`/tasks/${a.id}/assignments`, { worker_id: await workerId('Bùi Anh Tuấn') })).status).toBe(422);
  });
  it('IT-RES-12 | Khoảng thời gian tra cứu không hợp lệ → 400', async () => {
    const c = await pm();
    expect((await c.get('/workers/availability?start=2028-02-01&end=2028-01-01')).status).toBe(400);
    expect((await c.get('/workers/availability?start=abc&end=2028-01-01')).status).toBe(400);
  });
});

describe('Dự báo chi phí (lương, vật tư, chi phí chung)', () => {
  it('IT-FC-01 | Dự báo vật tư lấy mặc định đơn giá, ĐVT, nhóm chi phí từ danh mục vật tư; mã GD-xxxxxxxx', async () => {
    const p = await newProject();
    const c = await pm();
    const r = await c.post(`/projects/${p.id}/forecasts`, { transaction_type: 'item', project_date: '2027-01-10', item_id: await itemId('MCT00002'), quantity: 1 });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ category: 'CP006', unit: 'DV', cost_price: 100000000, sales_price: 500000000 });
    expect(r.body.transaction_code).toMatch(/^GD-\d{8}$/);
  });
  it('IT-FC-02 | Dự báo vật tư thiếu mã vật tư → 422', async () => {
    const p = await newProject();
    const c = await pm();
    expect((await c.post(`/projects/${p.id}/forecasts`, { transaction_type: 'item', project_date: '2027-01-10', category: 'CP006' })).status).toBe(422);
  });
  it('IT-FC-03 | Nhóm chi phí không đúng loại (CP006 cho dự báo lương) → 422', async () => {
    const p = await newProject();
    const c = await pm();
    const r = await c.post(`/projects/${p.id}/forecasts`, { transaction_type: 'hour', project_date: '2027-01-10', category: 'CP006', quantity: 8, cost_price: 1 });
    expect(r.status).toBe(422);
  });
  it('IT-FC-04 | Dự báo lương theo nhân sự lấy đơn giá giờ công của nhân sự', async () => {
    const p = await newProject();
    const c = await pm();
    const r = await c.post(`/projects/${p.id}/forecasts`, { transaction_type: 'hour', project_date: '2027-01-10', category: 'CP001', worker_id: await workerId('Bùi Anh Tuấn'), quantity: 10 });
    expect(r.body).toMatchObject({ cost_price: 150000, unit: 'H' });
  });
  it('IT-FC-05 | Lập chi phí lương từ phân bổ nhân sự (giờ x đơn giá); chạy lại không nhân đôi', async () => {
    const p = await newProject({ start_date: '2028-10-02' });
    const t = await newTask(p.id, { name: 'T', category: 'CP001', start_date: '2028-10-02', finish_date: '2028-10-07' });
    const c = await pm();
    await c.post(`/tasks/${t.id}/assignments`, { worker_id: await workerId('Nghiêm Xuân Bắc'), hours: 40 }).expect(201);
    const r1 = await c.post(`/projects/${p.id}/forecasts/from-assignments`);
    expect(r1.body).toHaveLength(1);
    expect(r1.body[0]).toMatchObject({ quantity: 40, cost_price: 120000, category: 'CP001', task_id: t.id });
    const r2 = await c.post(`/projects/${p.id}/forecasts/from-assignments`);
    expect(r2.body).toHaveLength(0);
  });
  it('IT-FC-06 | Sửa & xóa dự báo; lọc theo loại', async () => {
    const p = await newProject();
    const c = await pm();
    const f = (await c.post(`/projects/${p.id}/forecasts`, { transaction_type: 'expense', project_date: '2027-01-10', category: 'CP040', quantity: 1, cost_price: 300000 })).body;
    const u = await c.put(`/forecasts/${f.id}`, { cost_price: 350000 });
    expect(u.body.cost_price).toBe(350000);
    expect((await c.get(`/projects/${p.id}/forecasts?type=expense`)).body).toHaveLength(1);
    expect((await c.get(`/projects/${p.id}/forecasts?type=item`)).body).toHaveLength(0);
    await c.del(`/forecasts/${f.id}`).expect(204);
  });
  it('IT-FC-07 | Task của dự án khác → 422', async () => {
    const p1 = await newProject();
    const p2 = await newProject();
    const t = await newTask(p2.id, { name: 'T' });
    const c = await pm();
    expect((await c.post(`/projects/${p1.id}/forecasts`, { transaction_type: 'expense', project_date: '2027-01-10', category: 'CP040', task_id: t.id, cost_price: 1 })).status).toBe(422);
  });
});

describe('Doanh thu theo mốc thanh toán', () => {
  async function projectWithContract(value) {
    const c = await pm();
    const ct = (await c.post('/contracts', { name: 'HĐ', customer_id: await customerId(), contract_value: value })).body;
    return newProject({ contract_id: ct.id });
  }
  it('IT-REV-01 | Tạo mốc doanh thu TT lần 1, TT lần 2 với chiều tài chính', async () => {
    const p = await projectWithContract(500000000);
    const c = await pm();
    const r = await c.post(`/projects/${p.id}/forecasts`, { transaction_type: 'on_account', project_date: '2027-06-30', description: 'TT lần 1', sales_price: 200000000, dim_business_unit: 'TL1', dim_department: 'BP03' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ invoice_status: 'pending', dim_business_unit: 'TL1', cost_price: 0 });
  });
  it('IT-REV-02 | Mốc doanh thu thiếu mô tả hoặc giá trị ≤ 0 → 422', async () => {
    const p = await projectWithContract(500000000);
    const c = await pm();
    expect((await c.post(`/projects/${p.id}/forecasts`, { transaction_type: 'on_account', project_date: '2027-06-30', sales_price: 1 })).status).toBe(422);
    expect((await c.post(`/projects/${p.id}/forecasts`, { transaction_type: 'on_account', project_date: '2027-06-30', description: 'TT', sales_price: 0 })).status).toBe(422);
  });
  it('IT-REV-03 | Tổng các mốc vượt giá trị hợp đồng → 422', async () => {
    const p = await projectWithContract(500000000);
    const c = await pm();
    await c.post(`/projects/${p.id}/forecasts`, { transaction_type: 'on_account', project_date: '2027-06-30', description: 'TT1', sales_price: 300000000 }).expect(201);
    const r = await c.post(`/projects/${p.id}/forecasts`, { transaction_type: 'on_account', project_date: '2027-09-30', description: 'TT2', sales_price: 300000000 });
    expect(r.status).toBe(422);
    expect(r.body.error.message).toMatch(/vượt giá trị hợp đồng/);
  });
  it('IT-REV-04 | Xuất hóa đơn mốc → invoiced + ghi nhận doanh thu thực tế; xuất lần 2 → 422; sửa/xóa mốc đã xuất → 422', async () => {
    const p = await projectWithContract(500000000);
    const c = await pm();
    const m = (await c.post(`/projects/${p.id}/forecasts`, { transaction_type: 'on_account', project_date: '2027-06-30', description: 'TT1', sales_price: 200000000 })).body;
    const r = await c.post(`/forecasts/${m.id}/invoice`, { invoice_date: '2027-06-30' });
    expect(r.body.invoice_status).toBe('invoiced');
    expect((await c.post(`/forecasts/${m.id}/invoice`, {})).status).toBe(422);
    expect((await c.put(`/forecasts/${m.id}`, { sales_price: 1 })).status).toBe(422);
    expect((await c.del(`/forecasts/${m.id}`)).status).toBe(422);
    const tr = (await c.get(`/projects/${p.id}/transactions?type=revenue`)).body;
    expect(tr).toHaveLength(1);
    expect(tr[0].amount).toBe(200000000);
    expect((await c.post(`/forecasts/${m.id}/paid`)).body.invoice_status).toBe('paid');
  });
  it('IT-REV-05 | Xuất hóa đơn cho dự báo chi phí (không phải mốc doanh thu) → 422', async () => {
    const p = await newProject();
    const c = await pm();
    const f = (await c.post(`/projects/${p.id}/forecasts`, { transaction_type: 'expense', project_date: '2027-01-10', category: 'CP040', cost_price: 1 })).body;
    expect((await c.post(`/forecasts/${f.id}/invoice`, {})).status).toBe(422);
  });
  it('IT-REV-06 | Nhân viên công trường không được lập mốc doanh thu → 403', async () => {
    const p = await newProject();
    const c = await staff();
    expect((await c.post(`/projects/${p.id}/forecasts`, { transaction_type: 'on_account', project_date: '2027-06-30', description: 'x', sales_price: 1 })).status).toBe(403);
  });
});
