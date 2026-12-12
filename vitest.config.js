import { defineConfig } from 'vitest/config';
import { BaseSequencer } from 'vitest/node';
import './src/config.js';

const TEST_DB = process.env.TEST_DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/pm_test';

// Thứ tự chạy cố định: unit → api → e2e (các kịch bản E2E thay đổi dữ liệu demo nên chạy sau cùng)
const ORDER = ['tests/unit', 'tests/api', 'tests/e2e'];
class OrderedSequencer extends BaseSequencer {
  async sort(files) {
    const rank = (f) => ORDER.findIndex((p) => f.moduleId.replace(/\\/g, '/').includes(p));
    return [...files].sort((a, b) => rank(a) - rank(b) || a.moduleId.localeCompare(b.moduleId));
  }
}

export default defineConfig({
  test: {
    include: ['tests/**/*.test.js'],
    globalSetup: ['tests/global-setup.js'],
    env: { DATABASE_URL: TEST_DB, TZ: 'Asia/Ho_Chi_Minh' },
    fileParallelism: false,
    sequence: { sequencer: OrderedSequencer },   // các file test dùng chung một CSDL
    testTimeout: 30000,
    hookTimeout: 60000,
  },
});
