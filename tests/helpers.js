import request from 'supertest';
import { createApp } from '../src/app.js';
import { query } from '../src/db.js';
import { USERS } from '../src/seed.js';

export const app = createApp();
const tokens = {};

/** Đăng nhập (cache token) và trả về hàm gọi API có xác thực. */
export async function as(username) {
  if (!tokens[username]) {
    const u = USERS.find((x) => x.username === username);
    const res = await request(app).post('/api/auth/login').send({ username, password: u.password });
    if (res.status !== 200) throw new Error('Login failed ' + username);
    tokens[username] = res.body.token;
  }
  const t = tokens[username];
  const wrap = (m) => (url, body) => {
    const r = request(app)[m]('/api' + url).set('Authorization', `Bearer ${t}`);
    return body !== undefined ? r.send(body) : r;
  };
  return { get: wrap('get'), post: wrap('post'), put: wrap('put'), del: wrap('delete'), token: t };
}

export const pm = () => as('thamntk');
export const approver = () => as('quandh3');
export const staff = () => as('tuanba');
export const admin = () => as('admin');

let seq = 0;
export const uid = (p = 'T') => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`.toUpperCase();

export async function customerId(account = 'KH-000000001') {
  return (await query('SELECT id FROM customer WHERE account = $1', [account])).rows[0].id;
}
export async function itemId(no) {
  return (await query('SELECT id FROM item WHERE item_number = $1', [no])).rows[0].id;
}
export async function workerId(name) {
  return (await query('SELECT id FROM worker WHERE full_name = $1', [name])).rows[0].id;
}

/** Tạo nhanh một dự án thương mại để kiểm thử. */
export async function newProject(overrides = {}) {
  const c = await pm();
  const res = await c.post('/projects', {
    name: 'Dự án kiểm thử ' + uid(), project_type: 'fixed_price', project_group: 'TM',
    customer_id: await customerId(), start_date: '2027-01-04', end_date: '2029-12-31', ...overrides,
  });
  if (res.status !== 201) throw new Error('newProject: ' + JSON.stringify(res.body));
  return res.body;
}

export async function newTask(projectId, body) {
  const c = await pm();
  const res = await c.post(`/projects/${projectId}/tasks`, { start_date: '2027-01-04', finish_date: '2027-01-09', ...body });
  if (res.status !== 201) throw new Error('newTask: ' + JSON.stringify(res.body));
  return res.body;
}

/** Dự án có ngân sách đã duyệt với các dòng cho trước. */
export async function projectWithBudget(lines, projectOverrides = {}) {
  const c = await pm();
  const a = await approver();
  const p = await newProject(projectOverrides);
  const b = (await c.post(`/projects/${p.id}/budget`, { import_from_forecast: false, lines })).body;
  await c.post(`/budgets/${b.id}/submit`, {});
  await a.post(`/budgets/${b.id}/approve`, {});
  return { project: p, budget: b };
}
