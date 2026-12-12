import { Router } from 'express';
import { query } from '../db.js';
import { verifyPassword } from '../lib/password.js';
import { createSession, authenticate } from '../lib/auth.js';
import { parse, z } from '../lib/validate.js';
import { unauthorized } from '../lib/errors.js';

const r = Router();

r.post('/login', async (req, res) => {
  const body = parse(z.object({ username: z.string().min(1), password: z.string().min(1) }), req.body);
  const { rows } = await query('SELECT * FROM app_user WHERE username = $1 AND is_active', [body.username]);
  if (!rows.length || !verifyPassword(body.password, rows[0].password_hash)) {
    throw unauthorized('Sai tên đăng nhập hoặc mật khẩu');
  }
  const u = rows[0];
  const token = await createSession(u.id);
  res.json({ token, user: { id: u.id, username: u.username, full_name: u.full_name, role: u.role } });
});

r.post('/logout', authenticate, async (req, res) => {
  await query('DELETE FROM user_session WHERE token = $1', [req.token]);
  res.json({ ok: true });
});

r.get('/me', authenticate, (req, res) => res.json(req.user));

export default r;
