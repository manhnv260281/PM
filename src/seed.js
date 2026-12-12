import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getPool, closePool } from './db.js';
import { migrate } from './migrate.js';
import { hashPassword } from './lib/password.js';
import { createApp } from './app.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const USERS = [
  { username: 'admin',   password: 'Admin@123',    full_name: 'Quản trị hệ thống', role: 'admin' },
  { username: 'thamntk', password: 'Pm@123',       full_name: 'Nguyễn Thị Kim Thắm (PM)', role: 'pm' },
  { username: 'quandh3', password: 'Approver@123', full_name: 'Đỗ Hoàng Quân (Duyệt)', role: 'approver' },
  { username: 'tuanba',  password: 'Staff@123',    full_name: 'Bùi Anh Tuấn (Công trường)', role: 'staff' },
];

/** Nạp danh mục + tài khoản. */
export async function seedMaster() {
  const pool = getPool();
  await pool.query(fs.readFileSync(path.join(ROOT, 'db/seed/01_master.sql'), 'utf8'));
  for (const u of USERS) {
    await pool.query(
      'INSERT INTO app_user(username, full_name, password_hash, role) VALUES ($1,$2,$3,$4)',
      [u.username, u.full_name, hashPassword(u.password), u.role]);
  }
}

/** Client HTTP nhỏ gọi API của chính ứng dụng (đảm bảo dữ liệu demo tuân thủ nghiệp vụ). */
async function startClient() {
  const server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const tokens = {};
  const call = async (as, method, url, body) => {
    const res = await fetch(base + url, {
      method, headers: { 'content-type': 'application/json', ...(tokens[as] ? { authorization: `Bearer ${tokens[as]}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = res.status === 204 ? null : await res.json();
    if (!res.ok) throw new Error(`${method} ${url} -> ${res.status}: ${JSON.stringify(data)}`);
    return data;
  };
  for (const u of USERS) tokens[u.username] = (await call(null, 'POST', '/auth/login', { username: u.username, password: u.password })).token;
  return { call, close: () => new Promise((r) => server.close(r)) };
}

/** Dữ liệu demo bám theo kịch bản trong prototype / tài liệu giới thiệu. */
export async function seedDemo() {
  const { call, close } = await startClient();
  const pm = (m, u, b) => call('thamntk', m, u, b);
  const ap = (m, u, b) => call('quandh3', m, u, b);
  const st = (m, u, b) => call('tuanba', m, u, b);
  try {
    const customers = await pm('GET', '/master/customers');
    const items = await pm('GET', '/master/items');
    const workers = await pm('GET', '/master/workers');
    const cust = (acc) => customers.find((c) => c.account === acc).id;
    const item = (no) => items.find((i) => i.item_number === no).id;
    const worker = (name) => workers.find((w) => w.full_name === name).id;

    // 1) Hồ sơ thầu BG-000012 -> duyệt -> gửi -> xác nhận -> chuyển thành dự án DATM-000002
    const q = await pm('POST', '/quotations', {
      name: 'Dự án xây dựng - Thương mại', quotation_type: 'fixed_price', sales_unit: 'TLC',
      customer_id: cust('KH-000000001'), contact: 'Ông Nguyễn Văn Hải - 0243 825 1234',
      delivery_name: 'Công ty CP Đầu tư Du lịch Hà Nội',
      delivery_address: 'Công ty cổ phần đầu tư du lịch Hà Nội, P. Hàng Bồ - Q. Hoàn Kiếm - TP Hà Nội, VNM',
      sales_tax_group: 'OUT10%', valid_until: '2026-12-31',
      lines: [
        { description: 'Nhân công thi công phần thô', category: 'CP001', quantity: 1200, unit: 'H', cost_price: 110000, sales_price: 160000 },
        { description: 'Thép xây dựng CB400', category: 'CP006', item_id: item('MCT00001'), quantity: 45, unit: 'T', cost_price: 15500000, sales_price: 17000000 },
        { description: 'Bê tông thương phẩm M300', category: 'CP006', item_id: item('MCT00004'), quantity: 380, unit: 'M3', cost_price: 1250000, sales_price: 1400000 },
        { description: 'Máy thi công (cẩu, máy đào)', category: 'CP019', quantity: 60, unit: 'CA', cost_price: 3500000, sales_price: 4200000 },
        { description: 'Chi phí chung công trường', category: 'CP040', quantity: 1, unit: 'GOI', cost_price: 150000000, sales_price: 180000000 },
      ],
    });
    await pm('POST', `/quotations/${q.id}/opportunity`);
    await pm('POST', `/quotations/${q.id}/submit`, { comment: 'Kính trình duyệt hồ sơ thầu' });
    await ap('POST', `/quotations/${q.id}/approve`, { comment: 'Đồng ý' });
    await pm('POST', `/quotations/${q.id}/send`);
    await pm('POST', `/quotations/${q.id}/confirm`, { comment: 'Khách hàng đã ký xác nhận' });
    const conv = await pm('POST', `/quotations/${q.id}/convert`, { start_date: '2026-10-01', end_date: '2027-06-30', project_group: 'TM', retention_pct: 5 });

    // Hồ sơ thầu đang chờ duyệt và đang lập
    const q2 = await pm('POST', '/quotations', {
      name: 'Cải tạo nhà lớp học 3 tầng', customer_id: cust('KH-000000004'), sales_tax_group: 'VAT8%',
      lines: [
        { description: 'Phá dỡ, cải tạo', category: 'CP001', quantity: 600, unit: 'H', cost_price: 90000, sales_price: 130000 },
        { description: 'Gạch đặc A1', category: 'CP006', item_id: item('MCT00006'), quantity: 40000, unit: 'VIEN', cost_price: 1500, sales_price: 1800 },
      ],
    });
    await pm('POST', `/quotations/${q2.id}/submit`);
    await pm('POST', '/quotations', {
      name: 'Nhà điều hành dự án Ánh Dương', customer_id: cust('KH-000000003'), quotation_type: 'time_material',
      lines: [{ description: 'Tư vấn, thiết kế', category: 'CP002', quantity: 300, unit: 'H', cost_price: 150000, sales_price: 250000 }],
    });

    // 2) Dự án đầu tư nội bộ DAĐT-000001 và các dự án phụ (giai đoạn)
    const nb = await pm('POST', '/projects', {
      name: 'Dự án đầu tư xây dựng - Nội bộ', project_type: 'investment', project_group: 'NB',
      start_date: '2026-09-01', end_date: '2027-12-31', department: 'BP03', budget_control: 'block',
    });
    await pm('POST', `/projects/${nb.id}/subprojects`, { name: 'Dự án đầu tư xây dựng - Nội bộ [GĐ 01]' });
    await pm('POST', `/projects/${nb.id}/subprojects`, { name: 'Dự án đầu tư xây dựng - Nội bộ [GĐ 02]', start_date: '2026-10-01' });
    const gd3 = await pm('POST', `/projects/${nb.id}/subprojects`, { name: 'Dự án đầu tư xây dựng - Nội bộ [GĐ 03]', start_date: '2026-11-02' });
    // WBS mẫu: 1 Mời thầu, 2 Thi công (2.1 Thuê nhân công ngoài, 2.2 Tự thi công)
    const t1 = await pm('POST', `/projects/${gd3.id}/tasks`, { name: 'Mời thầu', category: 'CP001', start_date: '2026-11-03', finish_date: '2026-11-10' });
    const t2 = await pm('POST', `/projects/${gd3.id}/tasks`, { name: 'Thi công', start_date: '2026-11-11', finish_date: '2026-12-11' });
    await pm('POST', `/projects/${gd3.id}/tasks`, { name: 'Thuê nhân công ngoài', parent_id: t2.id, category: 'CP055', start_date: '2026-11-11', finish_date: '2026-11-25', predecessor_ids: [t1.id] });
    const t22 = await pm('POST', `/projects/${gd3.id}/tasks`, { name: 'Tự thi công', parent_id: t2.id, category: 'CP001', start_date: '2026-11-11', finish_date: '2026-12-11', predecessor_ids: [t1.id] });
    await pm('POST', `/tasks/${t1.id}/assignments`, { worker_id: worker('Bùi Anh Tuấn'), booking_type: 'hard' });
    await pm('POST', `/tasks/${t22.id}/assignments`, { worker_id: worker('Bùi Văn Trung'), booking_type: 'soft' });

    // 3) Dự án thương mại DATM-000003: WBS, nguồn lực, dự báo, ngân sách, chi phí thực tế, hóa đơn
    const ct = await pm('POST', '/contracts', {
      name: 'Hợp đồng thi công Dự án xây dựng - Thương Mại 003', customer_id: cust('KH-000000002'),
      contract_value: 550000000, sign_date: '2026-09-20', start_date: '2026-10-01', end_date: '2027-03-31', retention_pct: 5, status: 'active',
    });
    const p3 = await pm('POST', '/projects', {
      name: 'Dự án xây dựng - Thương Mại 003', project_type: 'fixed_price', project_group: 'TM', contract_id: ct.id,
      customer_id: cust('KH-000000002'), manager_id: worker('Đỗ Hoàng Quân'), department: 'BP03', location: 'Hải Phòng',
      start_date: '2026-10-01', end_date: '2027-03-31', budget_control: 'warn',
    });
    const a1 = await pm('POST', `/projects/${p3.id}/tasks`, { name: 'Chuẩn bị mặt bằng', category: 'CP001', start_date: '2026-10-01', finish_date: '2026-10-10', num_resources: 2 });
    const a2 = await pm('POST', `/projects/${p3.id}/tasks`, { name: 'Phần móng', start_date: '2026-10-12', finish_date: '2026-11-30' });
    const a21 = await pm('POST', `/projects/${p3.id}/tasks`, { name: 'Đào đất, đổ bê tông lót', parent_id: a2.id, category: 'CP001', start_date: '2026-10-12', finish_date: '2026-10-24', predecessor_ids: [a1.id] });
    const a22 = await pm('POST', `/projects/${p3.id}/tasks`, { name: 'Cốt thép, ván khuôn, bê tông móng', parent_id: a2.id, category: 'CP001', start_date: '2026-10-26', finish_date: '2026-11-30', num_resources: 2, predecessor_ids: [a21.id] });
    const a3 = await pm('POST', `/projects/${p3.id}/tasks`, { name: 'Phần thân', category: 'CP001', start_date: '2026-12-01', finish_date: '2027-02-27', num_resources: 3, predecessor_ids: [a2.id] });
    await pm('POST', `/projects/${p3.id}/tasks`, { name: 'Hoàn thiện & bàn giao', category: 'CP001', start_date: '2027-03-01', finish_date: '2027-03-31', num_resources: 2, predecessor_ids: [a3.id] });
    await pm('POST', `/tasks/${a1.id}/assign-auto`, { booking_type: 'hard', department: 'BP03.1' });
    await pm('POST', `/tasks/${a22.id}/assignments`, { worker_id: worker('Mạc Hồng Linh'), booking_type: 'hard' });
    await pm('POST', `/tasks/${a3.id}/assignments`, { worker_id: worker('Trần Văn Hùng'), booking_type: 'soft' });

    // Dự báo: lương (từ phân bổ) + nhân công + vật tư + chi phí chung + doanh thu theo mốc
    await pm('POST', `/projects/${p3.id}/forecasts/from-assignments`);
    await pm('POST', `/projects/${p3.id}/forecasts`, { transaction_type: 'hour', project_date: '2026-10-01', category: 'CP001', description: 'Nhân công trực tiếp', quantity: 10, unit: 'H', cost_price: 120000 });
    await pm('POST', `/projects/${p3.id}/forecasts`, { transaction_type: 'item', project_date: '2026-10-26', task_id: a22.id, item_id: item('MCT00002'), quantity: 1,
      dim_business_unit: 'TL1', dim_department: 'BP03', dim_division: 'BP03.1', dim_location: 'LC.02' });
    await pm('POST', `/projects/${p3.id}/forecasts`, { transaction_type: 'expense', project_date: '2026-10-01', category: 'CP040', description: 'Chi phí chung', quantity: 1, cost_price: 300000 });
    await pm('POST', `/projects/${p3.id}/forecasts`, { transaction_type: 'expense', project_date: '2026-10-12', category: 'CP019', description: 'Ca máy đào', quantity: 10, unit: 'CA', cost_price: 3500000 });
    const m1 = await pm('POST', `/projects/${p3.id}/forecasts`, { transaction_type: 'on_account', project_date: '2026-11-30', description: 'TT lần 1', sales_price: 200000000, dim_business_unit: 'TL1', dim_department: 'BP03' });
    await pm('POST', `/projects/${p3.id}/forecasts`, { transaction_type: 'on_account', project_date: '2027-03-31', description: 'TT lần 2', sales_price: 300000000, dim_business_unit: 'TL1', dim_department: 'BP03' });

    // Ngân sách: tạo từ dự báo -> submit -> duyệt
    const b3 = await pm('POST', `/projects/${p3.id}/budget`, { description: 'Ngân sách thi công giai đoạn 1', original_model: '01' });
    await pm('POST', `/budgets/${b3.id}/submit`, { comment: 'Trình duyệt ngân sách' });
    await ap('POST', `/budgets/${b3.id}/approve`, { comment: 'Duyệt' });

    // Tiến độ & chất lượng
    await st('POST', `/tasks/${a1.id}/progress`, { status: 'completed', percent_complete: 100, actual_start: '2026-10-01', actual_finish: '2026-10-10', inspection_result: 'accepted' });
    await st('POST', `/tasks/${a21.id}/progress`, { status: 'completed', percent_complete: 100, actual_start: '2026-10-12', actual_finish: '2026-10-26' });
    await st('POST', `/tasks/${a22.id}/progress`, { status: 'delayed', percent_complete: 45, actual_start: '2026-10-27', quality_note: 'Cần kiểm tra lại hạng mục cốt thép và cập nhật biên bản nghiệm thu.' });
    await st('POST', `/tasks/${a22.id}/issues`, { title: 'Khoảng cách cốt đai móng M3 không đạt thiết kế', severity: 'high', due_date: '2026-12-15' });
    await st('POST', `/tasks/${a22.id}/issues`, { title: 'Bê tông lót móng M5 bị rỗ bề mặt', severity: 'medium', due_date: '2026-12-20' });

    // Chi phí thực tế
    await st('POST', `/projects/${p3.id}/transactions`, { transaction_type: 'hour', category: 'CP001', task_id: a1.id, trans_date: '2026-10-10', worker_id: worker('Bùi Anh Tuấn'), quantity: 64, description: 'Chấm công chuẩn bị mặt bằng' });
    await st('POST', `/projects/${p3.id}/transactions`, { transaction_type: 'item', category: 'CP006', task_id: a22.id, trans_date: '2026-11-05', item_id: item('MCT00002'), quantity: 1, amount: 95000000, description: 'Xuất kho vật tư hoàn thiện' });
    await st('POST', `/projects/${p3.id}/transactions`, { transaction_type: 'expense', category: 'CP019', trans_date: '2026-10-20', quantity: 6, amount: 21000000, description: 'Thuê máy đào' });
    await st('POST', `/projects/${p3.id}/transactions`, { transaction_type: 'expense', category: 'CP040', trans_date: '2026-11-15', amount: 280000, description: 'Văn phòng phẩm, điện nước' });
    await pm('POST', `/forecasts/${m1.id}/invoice`, { invoice_date: '2026-11-30' });

    // 4) Dự án DATM-000007: ngân sách đã duyệt 13.200.000 + điều chỉnh NSĐC đang chờ submit
    const p7 = await pm('POST', '/projects', {
      code: 'DATM-000007', name: 'Dự án xây dựng - Thương Mại 007', project_type: 'fixed_price', project_group: 'TM',
      customer_id: cust('KH-000000001'), start_date: '2026-11-02', end_date: '2027-05-29',
    });
    const b7 = await pm('POST', `/projects/${p7.id}/budget`, {
      description: 'Ngân sách gốc', import_from_forecast: false,
      lines: [
        { transaction_type: 'hour', category: 'CP001', original_amount: 1200000 },
        { transaction_type: 'expense', category: 'CP019', original_amount: 2000000 },
        { transaction_type: 'item', category: 'CP006', original_amount: 10000000 },
      ],
    });
    await pm('POST', `/budgets/${b7.id}/submit`);
    await ap('POST', `/budgets/${b7.id}/approve`);
    await pm('POST', `/budgets/${b7.id}/revisions`, {
      description: 'Bổ sung khối lượng phát sinh theo yêu cầu CĐT', requester_type: 'customer', requested_by: 'ThamNTK',
      comment: 'Duyệt ngân sách điều chỉnh', revision_date: '2026-12-01', requested_date: '2026-12-01',
      lines: [
        { transaction_type: 'hour', category: 'CP001', revision_amount: 1200000 },
        { transaction_type: 'expense', category: 'CP019', revision_amount: 2000000 },
        { transaction_type: 'item', category: 'CP006', revision_amount: 20000000 },
      ],
    });
    return { quotation: q, converted: conv, internal: nb, project3: p3, project7: p7 };
  } finally {
    await close();
  }
}

export async function resetAndSeed({ demo = true, log = console.log } = {}) {
  await migrate({ reset: true, log });
  await seedMaster();
  log('Đã nạp dữ liệu danh mục và tài khoản');
  if (demo) {
    await seedDemo();
    log('Đã nạp dữ liệu demo');
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  resetAndSeed({ demo: !process.argv.includes('--master-only') })
    .then(() => closePool())
    .catch(async (e) => { console.error(e); await closePool(); process.exit(1); });
}
