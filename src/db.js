import pg from 'pg';
import { config } from './config.js';

// NUMERIC -> number (giá trị tiền tệ VND nằm trong phạm vi an toàn của double)
pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));
// DATE -> chuỗi 'YYYY-MM-DD' (tránh lệch múi giờ)
pg.types.setTypeParser(1082, (v) => v);
// BIGINT (count) -> number
pg.types.setTypeParser(20, (v) => (v === null ? null : Number(v)));

let pool = null;

export function getPool() {
  if (!pool) pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10 });
  return pool;
}

export function setDatabaseUrl(url) {
  config.databaseUrl = url;
}

export async function closePool() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

export function query(text, params) {
  return getPool().query(text, params);
}

/** Chạy hàm trong một transaction; tự ROLLBACK khi lỗi. */
export async function tx(fn) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
