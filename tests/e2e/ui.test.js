// Kiểm thử giao diện end-to-end (trình duyệt Chromium headless qua Playwright)
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { chromium } from 'playwright';
import { app } from '../helpers.js';

let server;
let browser;
let page;
let base;
const pageErrors = [];

async function login(username, password) {
  await page.goto(base + '/');
  await page.evaluate(() => { localStorage.clear(); location.hash = ''; });
  await page.reload();
  await page.fill('input[name=username]', username);
  await page.fill('input[name=password]', password);
  await page.click('button[type=submit]');
  await page.waitForSelector('#workspace .panel');
  await settle();
}

/** Chờ ứng dụng vẽ xong màn hình (cờ body[data-ready]). */
async function settle() {
  await page.waitForTimeout(30);
  await page.waitForSelector('body:not([data-ready="false"])');
}

async function go(screen) {
  await page.evaluate((s) => { location.hash = s; }, screen);
  await page.waitForFunction((s) => document.querySelector(`.nav-btn[data-screen="${s}"]`)?.classList.contains('active'), screen);
  await settle();
}

async function pickProject(code) {
  const value = await page.$eval('#projectPicker', (s, c) => [...s.options].find((o) => o.text.startsWith(c))?.value, code);
  await page.selectOption('#projectPicker', value);
  await settle();
}

async function toast() {
  const el = await page.waitForSelector('#toast .toast');
  const text = await el.textContent();
  await settle();
  await page.evaluate(() => { document.querySelector('#toast').innerHTML = ''; });
  return text;
}

beforeAll(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.on('pageerror', (e) => pageErrors.push(e.message));
});

afterAll(async () => {
  await browser?.close();
  await new Promise((r) => server.close(r));
});

describe('Giao diện web (E2E)', () => {
  it('E2E-01 | Đăng nhập sai mật khẩu hiển thị thông báo lỗi', async () => {
    await page.goto(base + '/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.fill('input[name=username]', 'thamntk');
    await page.fill('input[name=password]', 'sai-mat-khau');
    await page.click('button[type=submit]');
    expect(await toast()).toMatch(/Sai tên đăng nhập/);
  });

  it('E2E-02 | Đăng nhập PM → hiển thị 10 chức năng trên thanh điều hướng theo prototype', async () => {
    await login('thamntk', 'Pm@123');
    const nav = await page.$$eval('.nav-btn', (els) => els.map((e) => e.textContent.trim()));
    expect(nav).toEqual(['Hồ sơ thầu', 'Mã dự án', 'WBS & task', 'Phân bổ nguồn lực', 'Tiến độ & chất lượng',
      'Chi phí vật tư', 'Doanh thu', 'Duyệt ngân sách', 'Điều chỉnh ngân sách', 'Báo cáo']);
    expect(await page.textContent('#pageTitle')).toBe('Tạo hồ sơ thầu');
  });

  it('E2E-03 | Tạo hồ sơ thầu mới, thêm hạng mục và gửi phê duyệt', async () => {
    await go('quotation');
    await page.click('[data-act="new"]');
    await settle();
    await page.fill('#qForm input[name=name]', 'Hồ sơ thầu E2E - Nhà xưởng');
    await page.click('[data-act="save"]');
    expect(await toast()).toMatch(/Đã lưu hồ sơ thầu/);
    await page.fill('#newLine input[name=description]', 'Nhân công lắp dựng');
    await page.selectOption('#newLine select[name=category]', 'CP001');
    await page.fill('#newLine input[name=quantity]', '200');
    await page.fill('#newLine input[name=cost_price]', '100000');
    await page.fill('#newLine input[name=sales_price]', '150000');
    await page.click('[data-act="addLine"]');
    expect(await toast()).toMatch(/Đã thêm hạng mục/);
    expect(await page.textContent('.side-card')).toContain('30,000,000.00');
    await page.click('[data-act="submit"]');
    expect(await toast()).toMatch(/Đã gửi phê duyệt/);
    expect(await page.textContent('.panel-head')).toContain('Chờ duyệt');
  });

  it('E2E-04 | Người duyệt đăng nhập và duyệt hồ sơ thầu', async () => {
    await login('quandh3', 'Approver@123');
    await go('quotation');
    const row = page.locator('tr.clickable', { hasText: 'Hồ sơ thầu E2E - Nhà xưởng' });
    await row.click();
    await settle();
    await page.click('[data-act="approve"]');
    expect(await toast()).toMatch(/Đã duyệt/);
    expect(await page.textContent('.panel-head')).toContain('Approved');
  });

  it('E2E-05 | Màn hình Mã dự án: danh sách có DATM-000003, chọn dự án và tạo dự án phụ qua hộp thoại', async () => {
    await login('thamntk', 'Pm@123');
    await go('project');
    await page.locator('tr.clickable', { hasText: 'DAĐT-000001-03' }).waitFor();
    await page.locator('tr.clickable', { hasText: 'DATM-000003' }).click();
    await settle();
    expect(await page.textContent('.panel-head h2')).toContain('DATM-000003');
    await page.locator('tr.clickable').filter({ has: page.locator('td:first-child', { hasText: /^DAĐT-000001$/ }) }).click();
    await settle();
    await page.click('[data-act="sub"]');
    await page.fill('#modalBody input[name=name]', 'Dự án đầu tư xây dựng - Nội bộ [GĐ 04]');
    await page.click('#modalActions button[data-i="0"]');
    expect(await toast()).toMatch(/DAĐT-000001-04/);
  });

  it('E2E-06 | WBS: hiển thị cây task, thêm task mới với predecessor và tự tính effort', async () => {
    await pickProject('DAĐT-000001-03');
    await go('wbs');
    const codes = await page.$$eval('tbody tr td:first-child', (tds) => tds.map((t) => t.textContent));
    expect(codes.slice(0, 4)).toEqual(['1', '2', '2.1', '2.2']);
    await page.click('[data-act="add"]');
    await page.fill('#modalBody input[name=name]', 'Nghiệm thu bàn giao');
    await page.fill('#modalBody input[name=start_date]', '2026-12-14');
    await page.fill('#modalBody input[name=finish_date]', '2026-12-19');
    await page.fill('#modalBody input[name=predecessors]', '2');
    await page.click('#modalActions button[data-i="0"]');
    expect(await toast()).toMatch(/Đã tạo task/);
    const row = page.locator('tbody tr', { hasText: 'Nghiệm thu bàn giao' });
    expect(await row.locator('td').nth(0).textContent()).toBe('3');
    expect(await row.locator('td').nth(6).textContent()).toBe('48.00');
  });

  it('E2E-07 | Phân bổ nguồn lực: thanh năng lực nhân sự và phân bổ soft book qua hộp thoại', async () => {
    await go('resource');
    await page.selectOption('#workspace select[name=task]', { label: '3 Nghiệm thu bàn giao' });
    await settle();
    expect(await page.$$eval('.worker-line', (x) => x.length)).toBeGreaterThan(3);
    await page.click('.panel-head [data-act="assign"]');
    await page.locator('#modalBody tr', { hasText: 'Bùi Văn Trung' }).locator('input.wsel').check();
    await page.click('#modalActions button[data-i="0"]');
    expect(await toast()).toMatch(/Đã phân bổ/);
    expect(await page.locator('#workspace tr', { hasText: 'Bùi Văn Trung' }).last().textContent()).toContain('Soft book');
  });

  it('E2E-08 | Tiến độ & chất lượng: cập nhật 50% và ghi nhận lỗi chất lượng', async () => {
    await go('progress');
    await page.locator('tr.clickable', { hasText: 'Nghiệm thu bàn giao' }).click();
    await settle();
    await page.selectOption('#prForm select[name=status]', 'in_process');
    await page.fill('#prForm input[name=percent_complete]', '50');
    await page.click('.btn-row [data-act="save"]');
    expect(await toast()).toMatch(/Đã cập nhật tiến độ/);
    await page.click('[data-act="issue"]');
    await page.fill('#modalBody input[name=title]', 'Thiếu biên bản nghiệm thu nội bộ');
    await page.click('#modalActions button[data-i="0"]');
    expect(await toast()).toMatch(/Đã ghi nhận lỗi/);
    expect(await page.textContent('.panel-head')).toMatch(/Có 1 lỗi cần khắc phục/);
  });

  it('E2E-09 | Chi phí vật tư: thêm forecast vật tư cho dự án DATM-000003', async () => {
    await pickProject('DATM-000003');
    await go('cost');
    await page.click('[data-act="tab"][data-tab="item"]');
    await settle();
    await page.selectOption('#fcForm select[name=item_id]', { label: 'MCT00003 - Xi măng PCB40 (bao 50kg)' });
    await page.fill('#fcPrice input[name=quantity]', '500');
    await page.click('[data-act="saveF"]');
    expect(await toast()).toMatch(/Đã lưu forecast/);
    expect(await page.locator('#workspace tr', { hasText: 'MCT00003' }).textContent()).toContain('42,500,000.00');
  });

  it('E2E-10 | Doanh thu: hiển thị mốc TT lần 1 (Đã xuất), TT lần 2 (Chờ)', async () => {
    await go('revenue');
    const t = await page.textContent('#workspace');
    expect(t).toContain('TT lần 1');
    expect(t).toContain('Đã xuất');
    expect(t).toContain('TT lần 2');
    expect(t).toContain('550,000,000.00');
  });

  it('E2E-11 | Duyệt ngân sách: hiện thông báo "Latest action taken" và trạng thái Approved', async () => {
    await go('budget');
    expect(await page.textContent('.message')).toMatch(/Latest action taken: .* User: quandh3/);
    expect(await page.textContent('.panel-head')).toContain('Approved');
    expect(await page.$$eval('tr[data-line]', (x) => x.length)).toBe(5);
  });

  it('E2E-12 | Điều chỉnh ngân sách DATM-000007: tổng trước 13.2M, điều chỉnh 23.2M, mới 36.4M → Submit', async () => {
    await pickProject('DATM-000007');
    await go('revision');
    const metrics = await page.$$eval('.metric strong', (x) => x.map((e) => e.textContent));
    expect(metrics.slice(0, 3)).toEqual(['13,200,000.00', '23,200,000.00', '36,400,000.00']);
    await page.click('.panel-head [data-act="submit"]');
    await page.click('#modalActions button[data-i="0"]');
    expect(await toast()).toMatch(/Đã submit/);
    expect(await page.$$eval('.metric strong', (x) => x[3].textContent)).toBe('Chờ duyệt');
  });

  it('E2E-13 | Báo cáo lãnh đạo: 6 thẻ báo cáo, KPI tiến độ và bảng hiệu quả dự án', async () => {
    await go('reports');
    const cards = await page.$$eval('.report-card h3', (x) => x.map((e) => e.textContent));
    expect(cards).toEqual(['Project Cost Recognition', 'Cash Position', 'KPI tiến độ', 'Phân tích chi phí', 'Tổng hợp hóa đơn', 'Cảnh báo']);
    expect(await page.textContent('#workspace')).toContain('DATM-000003');
  });

  it('E2E-14 | Nhân viên công trường đăng nhập không thấy nút tạo/duyệt ngân sách nhưng xem được báo cáo', async () => {
    await login('tuanba', 'Staff@123');
    await go('reports');
    expect(await page.$$eval('.report-card', (x) => x.length)).toBe(6);
    await go('budget');
    expect(await page.$('[data-act="approve"]')).toBeNull();
  });

  it('E2E-15 | Không phát sinh lỗi JavaScript trên trang trong toàn bộ kịch bản', () => {
    expect(pageErrors, pageErrors.join('\n')).toEqual([]);
  });
});
