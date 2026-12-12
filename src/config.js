import fs from 'node:fs';
import path from 'node:path';

// Nạp biến môi trường từ file .env (nếu có) — không cần thư viện dotenv
const envFile = path.resolve(process.cwd(), '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

export const config = {
  databaseUrl: process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/pm_dev',
  port: Number(process.env.PORT || 3000),
  sessionHours: Number(process.env.SESSION_HOURS || 12),
};
