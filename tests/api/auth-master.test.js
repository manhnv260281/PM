import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app, pm, staff, admin, uid } from '../helpers.js';

describe('Xác thực & phân quyền', () => {
  it('IT-AUTH-01 | Đăng nhập đúng tài khoản → 200, trả token 64 ký tự và vai trò', async () => {
    const res = await request(app).post('/api/auth/login').send({ username: 'thamntk', password: 'Pm@123' });
    expect(res.status).toBe(200);
    expect(res.body.token).toMatch(/^[0-9a-f]{64}$/);
    expect(res.body.user.role).toBe('pm');
  });
  it('IT-AUTH-02 | Sai mật khẩu → 401 UNAUTHORIZED', async () => {
    const res = await request(app).post('/api/auth/login').send({ username: 'thamntk', password: 'sai' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });
  it('IT-AUTH-03 | Thiếu tên đăng nhập → 400 BAD_REQUEST', async () => {
    const res = await request(app).post('/api/auth/login').send({ password: 'x' });
    expect(res.status).toBe(400);
  });
  it('IT-AUTH-04 | Gọi API không có token → 401', async () => {
    const res = await request(app).get('/api/projects');
    expect(res.status).toBe(401);
  });
  it('IT-AUTH-05 | Token giả mạo → 401', async () => {
    const res = await request(app).get('/api/projects').set('Authorization', 'Bearer ' + 'a'.repeat(64));
    expect(res.status).toBe(401);
  });
  it('IT-AUTH-06 | /auth/me trả thông tin người dùng hiện tại', async () => {
    const c = await pm();
    const res = await c.get('/auth/me');
    expect(res.body).toMatchObject({ username: 'thamntk', role: 'pm' });
  });
  it('IT-AUTH-07 | Đăng xuất → token bị vô hiệu hóa', async () => {
    const login = await request(app).post('/api/auth/login').send({ username: 'tuanba', password: 'Staff@123' });
    const t = login.body.token;
    await request(app).post('/api/auth/logout').set('Authorization', `Bearer ${t}`).expect(200);
    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${t}`);
    expect(res.status).toBe(401);
  });
  it('IT-AUTH-08 | Nhân viên (staff) không được tạo dự án → 403 FORBIDDEN', async () => {
    const c = await staff();
    const res = await c.post('/projects', { name: 'x', project_type: 'internal', project_group: 'NB', start_date: '2027-01-01' });
    expect(res.status).toBe(403);
  });
  it('IT-AUTH-09 | API không tồn tại → 404 JSON', async () => {
    const c = await pm();
    const res = await c.get('/khong-ton-tai');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
  it('IT-AUTH-10 | JSON sai cú pháp → 400 BAD_JSON', async () => {
    const res = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{"username":');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_JSON');
  });
});

describe('Danh mục (master data)', () => {
  it('IT-MD-01 | Lấy danh mục nhóm chi phí có CP001, CP006, CP040 với loại giao dịch đúng', async () => {
    const c = await pm();
    const res = await c.get('/master/categories');
    const map = Object.fromEntries(res.body.map((x) => [x.code, x.transaction_type]));
    expect(map).toMatchObject({ CP001: 'hour', CP006: 'item', CP040: 'expense' });
  });
  it('IT-MD-02 | Danh mục không hỗ trợ → 404', async () => {
    const c = await pm();
    expect((await c.get('/master/abc')).status).toBe(404);
  });
  it('IT-MD-03 | Tạo khách hàng mới → 201; trùng mã → 409 DUPLICATE', async () => {
    const c = await pm();
    const account = 'KH-' + uid();
    const r1 = await c.post('/master/customers', { account, name: 'Công ty TNHH Kiểm thử' });
    expect(r1.status).toBe(201);
    const r2 = await c.post('/master/customers', { account, name: 'Trùng' });
    expect(r2.status).toBe(409);
    expect(r2.body.error.code).toBe('DUPLICATE');
  });
  it('IT-MD-04 | Sửa khách hàng → cập nhật tên', async () => {
    const c = await pm();
    const r1 = await c.post('/master/customers', { account: 'KH-' + uid(), name: 'Tên cũ' });
    const r2 = await c.put(`/master/customers/${r1.body.id}`, { name: 'Tên mới' });
    expect(r2.body.name).toBe('Tên mới');
  });
  it('IT-MD-05 | Tạo nhân sự với đơn giá giờ âm → 400', async () => {
    const c = await admin();
    const res = await c.post('/master/workers', { code: uid(), full_name: 'A', hourly_cost: -1 });
    expect(res.status).toBe(400);
  });
  it('IT-MD-06 | Tạo vật tư mới với đơn vị không tồn tại → 409 FK_VIOLATION', async () => {
    const c = await pm();
    const res = await c.post('/master/items', { item_number: uid(), name: 'Vật tư X', unit: 'KHONGCO' });
    expect(res.status).toBe(409);
  });
});
