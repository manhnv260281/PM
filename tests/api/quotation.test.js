import { describe, it, expect } from 'vitest';
import { pm, approver, staff, customerId, itemId } from '../helpers.js';
import { query } from '../../src/db.js';

async function newQuotation(extra = {}) {
  const c = await pm();
  const res = await c.post('/quotations', {
    name: 'Hồ sơ thầu kiểm thử', customer_id: await customerId('KH-000000002'), sales_tax_group: 'OUT10%',
    lines: [
      { description: 'Nhân công', category: 'CP001', quantity: 100, cost_price: 100000, sales_price: 150000 },
      { description: 'Thép', category: 'CP006', item_id: await itemId('MCT00001'), quantity: 2, unit: 'T', cost_price: 15500000, sales_price: 17000000 },
    ],
    ...extra,
  });
  expect(res.status).toBe(201);
  return res.body;
}

async function toConfirmed() {
  const c = await pm();
  const a = await approver();
  const q = await newQuotation();
  await c.post(`/quotations/${q.id}/submit`, {}).expect(200);
  await a.post(`/quotations/${q.id}/approve`, {}).expect(200);
  await c.post(`/quotations/${q.id}/send`, {}).expect(200);
  await c.post(`/quotations/${q.id}/confirm`, {}).expect(200);
  return q;
}

describe('Hồ sơ thầu (Project quotation)', () => {
  it('IT-QT-01 | Tạo hồ sơ thầu → mã BG-xxxxxx, trạng thái created, tính tổng giá vốn/giá bán/thuế', async () => {
    const q = await newQuotation();
    expect(q.code).toMatch(/^BG-\d{6}$/);
    expect(q.status).toBe('created');
    expect(q.total_cost).toBe(100 * 100000 + 2 * 15500000);
    expect(q.total_sales).toBe(100 * 150000 + 2 * 17000000);
    expect(q.tax_amount).toBe(4900000);
    expect(q.total_with_tax).toBe(53900000);
    expect(q.margin).toBe(49000000 - 41000000);
  });
  it('IT-QT-02 | Thiếu tên hồ sơ → 400', async () => {
    const c = await pm();
    const res = await c.post('/quotations', { customer_id: await customerId() });
    expect(res.status).toBe(400);
  });
  it('IT-QT-03 | Gửi duyệt hồ sơ không có hạng mục → 422', async () => {
    const q = await newQuotation({ lines: [] });
    const c = await pm();
    const res = await c.post(`/quotations/${q.id}/submit`, {});
    expect(res.status).toBe(422);
  });
  it('IT-QT-04 | Dòng vật tư (CP006) không có mã vật tư → 422', async () => {
    const q = await newQuotation({ lines: [] });
    const c = await pm();
    const res = await c.post(`/quotations/${q.id}/lines`, { description: 'Vật tư', category: 'CP006', quantity: 1, cost_price: 1, sales_price: 1 });
    expect(res.status).toBe(422);
  });
  it('IT-QT-05 | Số lượng dòng ≤ 0 → 400', async () => {
    const q = await newQuotation({ lines: [] });
    const c = await pm();
    const res = await c.post(`/quotations/${q.id}/lines`, { description: 'NC', category: 'CP001', quantity: 0, cost_price: 1, sales_price: 1 });
    expect(res.status).toBe(400);
  });
  it('IT-QT-06 | Quy trình đầy đủ: created → submitted → approved → sent → confirmed, lưu lịch sử', async () => {
    const q = await toConfirmed();
    const c = await pm();
    const d = (await c.get(`/quotations/${q.id}`)).body;
    expect(d.status).toBe('confirmed');
    expect(d.history.map((h) => h.action)).toEqual(['confirm', 'send', 'approve', 'submit', 'create']);
  });
  it('IT-QT-07 | PM (không phải người duyệt) duyệt hồ sơ → 403', async () => {
    const q = await newQuotation();
    const c = await pm();
    await c.post(`/quotations/${q.id}/submit`, {});
    expect((await c.post(`/quotations/${q.id}/approve`, {})).status).toBe(403);
  });
  it('IT-QT-08 | Từ chối không nhập lý do → 422; có lý do → rejected, sửa lại → created', async () => {
    const q = await newQuotation();
    const c = await pm();
    const a = await approver();
    await c.post(`/quotations/${q.id}/submit`, {});
    expect((await a.post(`/quotations/${q.id}/reject`, {})).status).toBe(422);
    const r = await a.post(`/quotations/${q.id}/reject`, { comment: 'Giá vật tư chưa hợp lý' });
    expect(r.body.status).toBe('rejected');
    const e = await c.put(`/quotations/${q.id}`, { name: 'Hồ sơ thầu đã chỉnh giá' });
    expect(e.body.status).toBe('created');
  });
  it('IT-QT-09 | Sửa hồ sơ đã gửi duyệt → 422 (khóa chỉnh sửa)', async () => {
    const q = await newQuotation();
    const c = await pm();
    await c.post(`/quotations/${q.id}/submit`, {});
    expect((await c.put(`/quotations/${q.id}`, { name: 'x' })).status).toBe(422);
    expect((await c.post(`/quotations/${q.id}/lines`, { description: 'a', category: 'CP001', quantity: 1, cost_price: 1, sales_price: 1 })).status).toBe(422);
  });
  it('IT-QT-10 | Chuyển trạng thái sai thứ tự (send khi created) → 422', async () => {
    const q = await newQuotation();
    const c = await pm();
    expect((await c.post(`/quotations/${q.id}/send`, {})).status).toBe(422);
  });
  it('IT-QT-11 | Tạo opportunity cho hồ sơ; tạo lần 2 → 422; xác nhận → opportunity won', async () => {
    const c = await pm();
    const a = await approver();
    const q = await newQuotation();
    const o = await c.post(`/quotations/${q.id}/opportunity`);
    expect(o.status).toBe(201);
    expect(o.body.code).toMatch(/^CH-/);
    expect((await c.post(`/quotations/${q.id}/opportunity`)).status).toBe(422);
    await c.post(`/quotations/${q.id}/submit`, {});
    await a.post(`/quotations/${q.id}/approve`, {});
    await c.post(`/quotations/${q.id}/send`, {});
    await c.post(`/quotations/${q.id}/confirm`, {});
    const { rows } = await query('SELECT status FROM opportunity WHERE id = $1', [o.body.id]);
    expect(rows[0].status).toBe('won');
  });
  it('IT-QT-12 | Thua thầu → status lost', async () => {
    const c = await pm();
    const a = await approver();
    const q = await newQuotation();
    await c.post(`/quotations/${q.id}/submit`, {});
    await a.post(`/quotations/${q.id}/approve`, {});
    await c.post(`/quotations/${q.id}/send`, {});
    expect((await c.post(`/quotations/${q.id}/lost`, {})).body.status).toBe('lost');
  });
  it('IT-QT-13 | Chuyển hồ sơ chưa xác nhận thành dự án → 422', async () => {
    const q = await newQuotation();
    const c = await pm();
    expect((await c.post(`/quotations/${q.id}/convert`, { start_date: '2027-01-04' })).status).toBe(422);
  });
  it('IT-QT-14 | Chuyển hồ sơ đã xác nhận → tạo hợp đồng MHD + dự án DATM + dự báo chi phí; chuyển lần 2 → 422', async () => {
    const q = await toConfirmed();
    const c = await pm();
    const r = await c.post(`/quotations/${q.id}/convert`, { start_date: '2027-01-04', end_date: '2027-06-30', retention_pct: 5 });
    expect(r.status).toBe(201);
    expect(r.body.contract.code).toMatch(/^MHD-\d{8}$/);
    expect(r.body.project.code).toMatch(/^DATM-\d{6}$/);
    expect(r.body.contract.contract_value).toBe(q.total_with_tax);
    const f = (await c.get(`/projects/${r.body.project.id}/forecasts`)).body;
    expect(f).toHaveLength(2);
    expect(f.map((x) => x.transaction_type).sort()).toEqual(['hour', 'item']);
    expect((await c.post(`/quotations/${q.id}/convert`, { start_date: '2027-01-04' })).status).toBe(422);
  });
  it('IT-QT-15 | Xóa hồ sơ ở trạng thái created → 204; xóa hồ sơ đã duyệt → 422', async () => {
    const c = await pm();
    const q1 = await newQuotation();
    expect((await c.del(`/quotations/${q1.id}`)).status).toBe(204);
    expect((await c.get(`/quotations/${q1.id}`)).status).toBe(404);
    const q2 = await toConfirmed();
    expect((await c.del(`/quotations/${q2.id}`)).status).toBe(422);
  });
  it('IT-QT-16 | Tìm kiếm/lọc danh sách hồ sơ theo trạng thái và từ khóa', async () => {
    const c = await pm();
    const res = await c.get('/quotations?status=confirmed&q=' + encodeURIComponent('Thương mại'));
    expect(res.body.length).toBeGreaterThan(0);
    expect(res.body.every((x) => x.status === 'confirmed')).toBe(true);
  });
  it('IT-QT-17 | Nhân viên công trường không được tạo hồ sơ thầu → 403', async () => {
    const c = await staff();
    expect((await c.post('/quotations', { name: 'x', customer_id: 1 })).status).toBe(403);
  });
});
