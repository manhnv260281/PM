// Sinh tài liệu test case (docs/test-cases.md) và báo cáo kết quả kiểm thử (docs/test-report.md)
// từ kết quả JSON của Vitest (reports/vitest-results.json).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import '../src/config.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RESULTS = path.join(ROOT, 'reports/vitest-results.json');

const MODULES = {
  'UT-WD': ['Unit', 'Lịch làm việc & tính ngày công'],
  'UT-WBS': ['Unit', 'Thuật toán WBS (mã, roll-up, phụ thuộc)'],
  'UT-SEQ': ['Unit', 'Đánh số chứng từ'],
  'UT-PWD': ['Unit', 'Bảo mật mật khẩu'],
  'UT-RES': ['Unit', 'Tính năng lực nguồn lực'],
  'UT-VAL': ['Unit', 'Kiểm tra dữ liệu đầu vào'],
  'IT-AUTH': ['API', 'Xác thực & phân quyền'],
  'IT-MD': ['API', 'Danh mục (master data)'],
  'IT-QT': ['API', '1. Hồ sơ thầu'],
  'IT-CT': ['API', '2. Hợp đồng dự án'],
  'IT-PRJ': ['API', '2. Mã dự án & dự án phụ'],
  'IT-WBS': ['API', '3. WBS & task'],
  'IT-RES': ['API', '4. Phân bổ nguồn lực'],
  'IT-PRG': ['API', '5. Tiến độ & chất lượng'],
  'IT-FC': ['API', '6. Chi phí lương / vật tư / chi phí chung'],
  'IT-REV': ['API', '7. Doanh thu theo mốc thanh toán'],
  'IT-BUD': ['API', '8. Lập & duyệt ngân sách'],
  'IT-REVS': ['API', '9. Điều chỉnh ngân sách'],
  'IT-TRX': ['API', 'Chi phí thực tế & kiểm soát ngân sách'],
  'IT-RPT': ['API', '10. Báo cáo lãnh đạo'],
  'IT-DB': ['API', 'Ràng buộc CSDL PostgreSQL'],
  'IT-SEED': ['API', 'Dữ liệu test (seed)'],
  'E2E': ['E2E', 'Giao diện web (trình duyệt)'],
};

function moduleOf(id) {
  const key = Object.keys(MODULES).sort((a, b) => b.length - a.length).find((k) => id.startsWith(k + '-'));
  return key ? { key, level: MODULES[key][0], name: MODULES[key][1] } : { key: 'OTHER', level: '?', name: 'Khác' };
}

function parseTitle(title) {
  const m = /^([A-Z0-9-]+)\s*\|\s*(.*)$/.exec(title);
  const id = m ? m[1] : title;
  const text = m ? m[2] : title;
  const i = text.indexOf('→');
  return { id, text, scenario: i >= 0 ? text.slice(0, i).trim() : text, expected: i >= 0 ? text.slice(i + 1).trim() : 'Đúng như mô tả kịch bản' };
}

const esc = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');

async function dbVersion() {
  const client = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/pm_test' });
  try {
    await client.connect();
    const { rows } = await client.query('SHOW server_version');
    return 'PostgreSQL ' + rows[0].server_version;
  } catch {
    return 'PostgreSQL (không lấy được phiên bản)';
  } finally {
    await client.end().catch(() => {});
  }
}

async function main() {
  if (!fs.existsSync(RESULTS)) {
    console.error('Chưa có reports/vitest-results.json — hãy chạy: npm run test:report');
    process.exit(1);
  }
  const json = JSON.parse(fs.readFileSync(RESULTS, 'utf8'));
  const cases = [];
  for (const file of json.testResults) {
    const rel = path.relative(ROOT, file.name).replace(/\\/g, '/');
    for (const a of file.assertionResults) {
      const t = parseTitle(a.title);
      cases.push({ ...t, ...moduleOf(t.id), file: rel, suite: a.ancestorTitles.join(' › '), status: a.status,
        duration: a.duration ?? 0, failure: (a.failureMessages || []).join('\n') });
    }
  }
  const order = Object.keys(MODULES);
  cases.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key) || a.id.localeCompare(b.id, 'en', { numeric: true }));

  // ---------------- test-cases.md ----------------
  let tc = `# Danh sách test case\n\n> Sinh tự động từ mã nguồn kiểm thử bởi \`npm run test:report\` — mỗi test case tương ứng một hàm \`it()\` có cùng mã ID.\n\n`;
  tc += `Tổng số: **${cases.length}** test case (Unit: ${cases.filter((c) => c.level === 'Unit').length}, API/tích hợp: ${cases.filter((c) => c.level === 'API').length}, E2E giao diện: ${cases.filter((c) => c.level === 'E2E').length}).\n\n`;
  tc += `Quy ước mã: \`UT-*\` kiểm thử đơn vị, \`IT-*\` kiểm thử API/tích hợp với PostgreSQL thật, \`E2E-*\` kiểm thử giao diện trên trình duyệt Chromium.\nLoại: *Hợp lệ* = luồng nghiệp vụ đúng; *Ngoại lệ* = dữ liệu sai, vi phạm quy tắc nghiệp vụ hoặc phân quyền (hệ thống phải chặn).\n\nĐiều kiện tiên quyết chung: CSDL kiểm thử được tạo mới bằng migration + dữ liệu seed (xem \`docs/test-data.md\`); người dùng đăng nhập theo vai trò ghi trong kịch bản (mặc định: \`thamntk\` – quản lý dự án).\n\n`;
  let lastKey = null;
  for (const c of cases) {
    if (c.key !== lastKey) {
      tc += `\n## ${c.name} (${c.level})\n\nFile: \`${c.file}\`\n\n| Mã | Loại | Kịch bản kiểm thử → kết quả mong đợi |\n|---|---|---|\n`;
      lastKey = c.key;
    }
    const negative = /\b4\d\d\b|lỗi|không được|không đóng|không xóa|không tạo|vượt|sai/i.test(c.text);
    tc += `| ${c.id} | ${negative ? 'Ngoại lệ' : 'Hợp lệ'} | ${esc(c.text)} |\n`;
  }
  fs.writeFileSync(path.join(ROOT, 'docs/test-cases.md'), tc);

  // ---------------- test-report.md ----------------
  const passed = cases.filter((c) => c.status === 'passed').length;
  const failed = cases.filter((c) => c.status === 'failed').length;
  const skipped = cases.length - passed - failed;
  const totalMs = json.testResults.reduce((s, f) => s + ((f.endTime || 0) - (f.startTime || 0)), 0);
  const started = new Date(json.startTime || Date.now());
  const fmtTime = (d) => d.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  let r = `# Báo cáo kết quả kiểm thử (Test report)\n\n`;
  r += `| Thông tin | Giá trị |\n|---|---|\n`;
  r += `| Phần mềm | PM Xây lắp — Quản lý dự án ngành xây dựng, xây lắp |\n`;
  r += `| Thời điểm chạy | ${fmtTime(started)} (giờ Việt Nam) |\n`;
  r += `| Môi trường | Node.js ${process.version} · ${await dbVersion()} · ${os.type()} ${os.release()} · Chromium headless (Playwright) |\n`;
  const ver = (pkg) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'node_modules', pkg, 'package.json'), 'utf8')).version; } catch { return '?'; } };
  r += `| Công cụ | Vitest ${ver('vitest')} (JSON + JUnit reporter), Supertest ${ver('supertest')}, Playwright ${ver('playwright')} |\n`;
  r += `| CSDL kiểm thử | Tạo lại từ đầu mỗi lần chạy: migration \`db/migrations\` + seed \`db/seed\` + dữ liệu demo \`src/seed.js\` |\n`;
  r += `| Tổng thời gian | ${(totalMs / 1000).toFixed(1)} giây |\n\n`;
  r += `## 1. Tổng hợp\n\n| Tổng số | Đạt | Không đạt | Bỏ qua | Tỷ lệ đạt |\n|---|---|---|---|---|\n`;
  r += `| ${cases.length} | ${passed} | ${failed} | ${skipped} | ${((passed / Math.max(1, cases.length)) * 100).toFixed(1)}% |\n\n`;
  r += `**Kết luận:** ${failed === 0 ? 'Tất cả test case đều ĐẠT.' : `Có ${failed} test case KHÔNG ĐẠT — xem mục 4.`}\n\n`;
  r += `### Theo cấp độ kiểm thử\n\n| Cấp độ | Số TC | Đạt | Không đạt |\n|---|---|---|---|\n`;
  for (const lv of ['Unit', 'API', 'E2E']) {
    const x = cases.filter((c) => c.level === lv);
    r += `| ${{ Unit: 'Kiểm thử đơn vị (Unit)', API: 'Kiểm thử API / tích hợp CSDL', E2E: 'Kiểm thử giao diện (E2E)' }[lv]} | ${x.length} | ${x.filter((c) => c.status === 'passed').length} | ${x.filter((c) => c.status === 'failed').length} |\n`;
  }
  r += `\n### Theo chức năng\n\n| Chức năng | Cấp độ | Số TC | Đạt | Không đạt |\n|---|---|---|---|---|\n`;
  for (const key of order) {
    const x = cases.filter((c) => c.key === key);
    if (!x.length) continue;
    r += `| ${MODULES[key][1]} | ${MODULES[key][0]} | ${x.length} | ${x.filter((c) => c.status === 'passed').length} | ${x.filter((c) => c.status === 'failed').length} |\n`;
  }
  r += `\n## 2. Độ phủ chức năng so với tài liệu giới thiệu & prototype\n\n`;
  r += `| Chức năng (prototype / PPT) | Màn hình | Test case chính |\n|---|---|---|\n`;
  const cover = [
    ['Tạo, phê duyệt, gửi, xác nhận hồ sơ thầu; tạo opportunity; chuyển thành dự án thương mại', '1. Hồ sơ thầu', 'IT-QT-01…17, E2E-03, E2E-04'],
    ['Lập hợp đồng dự án', '2. Mã dự án (tab Project contracts)', 'IT-CT-01…02, IT-QT-14'],
    ['Tạo mã dự án, dự án phụ theo hierarchy, sao chép, đóng dự án', '2. Mã dự án', 'IT-PRJ-01…13, E2E-05'],
    ['Tạo WBS, chia nhỏ hạng mục, predecessor, indent/outdent, lỗi lập lịch', '3. WBS & task', 'UT-WBS-*, UT-WD-*, IT-WBS-01…11, E2E-06'],
    ['Phân bổ nguồn lực: soft/hard book, tự động phân bổ, năng lực theo tuần', '4. Phân bổ nguồn lực', 'UT-RES-*, IT-RES-01…12, E2E-07'],
    ['Cập nhật tiến độ thi công & chất lượng, nghiệm thu, lỗi cần khắc phục', '5. Tiến độ & chất lượng', 'IT-PRG-01…09, E2E-08'],
    ['Kế hoạch chi phí lương, nguyên vật liệu, chi phí chung theo task', '6. Chi phí vật tư', 'IT-FC-01…07, E2E-09'],
    ['Kế hoạch doanh thu theo mốc thanh toán, chiều tài chính, xuất hóa đơn', '7. Doanh thu', 'IT-REV-01…06, E2E-10'],
    ['Lập ngân sách (import từ dự toán/manual), duyệt bởi người được phân quyền hoặc hệ thống tự duyệt', '8. Duyệt ngân sách', 'IT-BUD-01…09, E2E-11'],
    ['Điều chỉnh ngân sách: revision, submit workflow, duyệt/từ chối', '9. Điều chỉnh ngân sách', 'IT-REVS-01…10, E2E-12'],
    ['Kiểm soát chi phí thực tế theo ngân sách', '6. Chi phí vật tư (tab Chi phí thực tế)', 'IT-TRX-01…09'],
    ['Báo cáo lãnh đạo: Cost recognition, Cash position, KPI, phân tích chi phí, tổng hợp hóa đơn, cảnh báo', '10. Báo cáo', 'IT-RPT-01…05, E2E-13'],
    ['Phân quyền người dùng (PM, người duyệt, công trường, quản trị)', 'Toàn hệ thống', 'IT-AUTH-01…10, E2E-14'],
  ];
  for (const row of cover) r += `| ${row.join(' | ')} |\n`;
  r += `\n## 3. Chi tiết kết quả từng test case\n\n| Mã | Chức năng | Kịch bản | Kết quả | Thời gian (ms) |\n|---|---|---|---|---|\n`;
  for (const c of cases) {
    r += `| ${c.id} | ${esc(c.name)} | ${esc(c.text)} | ${c.status === 'passed' ? '✅ Đạt' : c.status === 'failed' ? '❌ Không đạt' : '⏭ Bỏ qua'} | ${Math.round(c.duration)} |\n`;
  }
  r += `\n## 4. Test case không đạt\n\n`;
  const fails = cases.filter((c) => c.status === 'failed');
  if (!fails.length) r += `Không có.\n`;
  for (const c of fails) r += `### ${c.id}\n\n${esc(c.text)}\n\n\`\`\`\n${c.failure.slice(0, 2000)}\n\`\`\`\n\n`;
  const defects = path.join(ROOT, 'docs/defects-found.md');
  if (fs.existsSync(defects)) r += `\n## 5. Lỗi phát hiện trong quá trình kiểm thử\n\n` + fs.readFileSync(defects, 'utf8').replace(/^# .*\n+/, '') + '\n';
  r += `\n---\n*Báo cáo sinh tự động bởi \`npm run test:report\`. Kết quả gốc: \`reports/vitest-results.json\`, \`reports/junit.xml\`.*\n`;
  fs.writeFileSync(path.join(ROOT, 'docs/test-report.md'), r);
  console.log(`Đã sinh docs/test-cases.md và docs/test-report.md — ${passed}/${cases.length} đạt`);
  if (failed) process.exitCode = 1;
}

main();
