import crypto from 'node:crypto';
import { query } from '../db.js';
import { config } from '../config.js';
import { unauthorized, forbidden } from './errors.js';

export async function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  await query(
    `INSERT INTO user_session(token, user_id, expires_at) VALUES ($1, $2, now() + ($3 || ' hours')::interval)`,
    [token, userId, String(config.sessionHours)]
  );
  return token;
}

export async function authenticate(req, _res, next) {
  const header = req.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return next(unauthorized());
  const { rows } = await query(
    `SELECT u.id, u.username, u.full_name, u.role FROM user_session s
       JOIN app_user u ON u.id = s.user_id
      WHERE s.token = $1 AND s.expires_at > now() AND u.is_active`,
    [token]
  );
  if (!rows.length) return next(unauthorized('Phiên đăng nhập không hợp lệ hoặc đã hết hạn'));
  req.user = rows[0];
  req.token = token;
  next();
}

/** Phân quyền theo vai trò. admin luôn được phép. */
export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    if (req.user.role === 'admin' || roles.includes(req.user.role)) return next();
    next(forbidden());
  };
}

export const canManage = requireRole('pm');           // lập hồ sơ, dự án, WBS, dự báo...
export const canApprove = requireRole('approver');    // duyệt hồ sơ thầu, ngân sách
export const canUpdateProgress = requireRole('pm', 'staff');
