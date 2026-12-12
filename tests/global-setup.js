// Khởi tạo CSDL kiểm thử: xóa sạch, chạy migration, nạp danh mục + dữ liệu demo.
import { setDatabaseUrl, closePool } from '../src/db.js';
import { resetAndSeed } from '../src/seed.js';

export default async function setup() {
  const url = process.env.TEST_DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/pm_test';
  if (!/test/i.test(url)) throw new Error('TEST_DATABASE_URL phải trỏ tới CSDL kiểm thử (tên chứa "test")');
  setDatabaseUrl(url);
  await resetAndSeed({ demo: true, log: () => {} });
  await closePool();
}
