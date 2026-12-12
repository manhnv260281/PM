# PM Xây lắp — Phần mềm quản lý dự án ngành xây dựng, xây lắp

Ứng dụng web quản lý dự án cho doanh nghiệp xây dựng / xây lắp, xây dựng theo **prototype "ERP Project Management – Input Prototype"** và tài liệu **"Giới thiệu giải pháp ERP – Project management V1.0"**: từ hồ sơ thầu → hợp đồng → dự án & WBS → phân bổ nguồn lực → tiến độ & chất lượng → dự báo chi phí/doanh thu → ngân sách & điều chỉnh → báo cáo lãnh đạo.

![Báo cáo lãnh đạo](docs/screenshots/10-bao-cao.png)

## Chức năng (10 màn hình theo prototype)

| # | Màn hình | Nghiệp vụ |
|---|---|---|
| 1 | Hồ sơ thầu | Lập hồ sơ thầu (project quotation) với hạng mục dự toán, thuế, lợi nhuận gộp; gửi phê duyệt → duyệt/từ chối → gửi KH → KH xác nhận / thua thầu; tạo opportunity; **chuyển thành hợp đồng + dự án thương mại** (tự sinh dự báo chi phí) |
| 2 | Mã dự án | Tạo dự án (mã tự sinh DATM-/DAĐT-), hợp đồng dự án, **dự án phụ** theo định dạng `-##`, sao chép dự án kèm WBS, đổi trạng thái created → in process → finished → closed (kiểm tra điều kiện đóng) |
| 3 | WBS & task | Cây WBS 1 / 2 / 2.1…, predecessor, indent/outdent, **tự tính duration theo ngày công (T2–T7) và effort = ngày công × 8h × nguồn lực**, roll-up task cha, báo lỗi lập lịch |
| 4 | Phân bổ nguồn lực | Tra cứu năng lực nhân sự theo tuần/ngày (Available/Partial/Booked), soft book, hard book (chặn vượt năng lực), tự động phân bổ, hủy, chuyển soft → hard |
| 5 | Tiến độ & chất lượng | Cập nhật trạng thái, % hoàn thành, effort còn lại, nghiệm thu; ghi nhận/khắc phục lỗi chất lượng; nhật ký tiến độ; roll-up theo effort |
| 6 | Chi phí vật tư | Kế hoạch chi phí lương (lập tự động từ phân bổ), nguyên vật liệu, chi phí chung theo task; **ghi nhận chi phí thực tế có kiểm soát ngân sách** (cảnh báo / chặn) |
| 7 | Doanh thu | Mốc doanh thu theo thanh toán (TT lần 1, 2…) với chiều tài chính; không vượt giá trị hợp đồng; xuất hóa đơn → ghi nhận doanh thu; đã thu |
| 8 | Duyệt ngân sách | Lập ngân sách từ dự báo (import) hoặc nhập tay; trình duyệt; duyệt bởi người được phân quyền **hoặc hệ thống tự duyệt**; Latest action taken |
| 9 | Điều chỉnh ngân sách | Revision NSĐC-: previous approved / revision amount / new budget, submit → duyệt / từ chối, thêm nhóm chi phí mới |
| 10 | Báo cáo | Dashboard lãnh đạo: Project cost recognition, Cash position, KPI tiến độ, phân tích chi phí (budget vs actual), tổng hợp hóa đơn, cảnh báo; bảng hiệu quả dự án; xuất CSV, in |

Phân quyền: `admin`, `pm` (quản lý dự án), `approver` (người duyệt), `staff` (công trường). Mọi thao tác workflow được ghi lịch sử. Ảnh chụp các màn hình: [docs/screenshots](docs/screenshots).

## Công nghệ

- **Backend**: Node.js ≥ 20, Express 5, `pg` (SQL thuần, không ORM), Zod kiểm tra dữ liệu.
- **CSDL**: PostgreSQL ≥ 13 — migration SQL trong `db/migrations`, seed trong `db/seed` + `src/seed.js`. Xem [docs/database.md](docs/database.md).
- **Frontend**: HTML/CSS/JS thuần (không cần build), giữ nguyên bố cục & style của prototype (`public/`).
- **Kiểm thử**: Vitest (unit + API/tích hợp với PostgreSQL thật qua Supertest) + Playwright (E2E trên Chromium).

## Cài đặt & chạy

```bash
# 1. PostgreSQL (hoặc dùng PostgreSQL có sẵn)
docker compose up -d            # tạo pm_dev và pm_test, user/pass postgres/postgres

# 2. Cấu hình
cp .env.example .env            # sửa DATABASE_URL / TEST_DATABASE_URL nếu cần

# 3. Cài đặt & khởi tạo dữ liệu
npm install
npm run db:reset                # xóa schema, chạy migration, nạp danh mục + dữ liệu demo
npm start                       # http://localhost:3000
```

Tài khoản demo: `thamntk / Pm@123` (quản lý dự án), `quandh3 / Approver@123` (người duyệt), `tuanba / Staff@123` (công trường), `admin / Admin@123`.

Lệnh khác: `npm run db:migrate` (chỉ chạy migration mới), `node src/seed.js --master-only` (chỉ nạp danh mục).

## Kiểm thử

```bash
npx playwright install chromium   # lần đầu, cho test E2E
npm test                          # chạy toàn bộ (unit → API → E2E) trên CSDL TEST_DATABASE_URL
npm run test:report               # chạy + sinh docs/test-cases.md, docs/test-report.md, reports/junit.xml
```

> ⚠️ CSDL kiểm thử (`TEST_DATABASE_URL`, tên phải chứa "test") bị **xóa và tạo lại** ở đầu mỗi lần chạy.

- Danh sách test case: [docs/test-cases.md](docs/test-cases.md)
- Dữ liệu test: [docs/test-data.md](docs/test-data.md)
- Báo cáo kết quả: [docs/test-report.md](docs/test-report.md) — lần chạy gần nhất **182/182 đạt**.

## Cấu trúc thư mục

```
db/migrations/      Lược đồ PostgreSQL (migration SQL)
db/seed/            Dữ liệu danh mục
src/
  app.js            Khởi tạo Express, xử lý lỗi
  routes/           API theo nghiệp vụ: quotations, contracts, projects, tasks, resources,
                    forecasts, budgets, transactions, reports, master, auth
  lib/              workdays (lịch làm việc), wbs (mã WBS, roll-up, phụ thuộc), sequence,
                    auth, validate, history, password
  seed.js           Nạp danh mục + tài khoản + dữ liệu demo (qua chính API)
public/             Giao diện web (index.html, app.css, app.js)
tests/unit|api|e2e  Bộ kiểm thử
scripts/            Sinh báo cáo kiểm thử
docs/               Thiết kế CSDL, test case, dữ liệu test, báo cáo kiểm thử, ảnh màn hình
```

## API chính (REST, JSON, xác thực Bearer token)

| Nhóm | Endpoint |
|---|---|
| Xác thực | `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` |
| Danh mục | `GET /api/master/{customers,workers,categories,items,units,tax-groups,departments,legal-entities,dimensions,forecast-models}` |
| Hồ sơ thầu | `GET/POST /api/quotations`, `GET/PUT/DELETE /api/quotations/:id`, `POST …/:id/{lines,submit,approve,reject,send,confirm,lost,opportunity,convert}` |
| Hợp đồng / dự án | `/api/contracts`, `/api/projects`, `POST /api/projects/:id/{subprojects,copy,status}` |
| WBS & tiến độ | `GET/POST /api/projects/:id/tasks`, `PUT/DELETE /api/tasks/:id`, `POST /api/tasks/:id/{indent,outdent,progress,complete,issues}`, `POST /api/issues/:id/resolve` |
| Nguồn lực | `GET /api/workers/availability`, `POST /api/tasks/:id/{assignments,assign-auto}`, `POST /api/assignments/:id/{cancel,harden}` |
| Dự báo / doanh thu | `GET/POST /api/projects/:id/forecasts`, `POST …/forecasts/from-assignments`, `PUT/DELETE /api/forecasts/:id`, `POST /api/forecasts/:id/{invoice,paid}` |
| Ngân sách | `GET/POST /api/projects/:id/budget`, `POST /api/budgets/:id/{import,submit,approve,reject,revisions}`, `PUT /api/budgets/:id/lines`, `/api/revisions/:id[/submit,approve,reject]` |
| Chi phí thực tế | `GET/POST /api/projects/:id/transactions` |
| Báo cáo | `GET /api/reports/dashboard[?project_id=]`, `GET /api/reports/cost-analysis.csv` |

Mã lỗi: 400 dữ liệu không hợp lệ · 401 chưa đăng nhập · 403 không có quyền · 404 không tồn tại · 409 trùng / vi phạm khóa ngoại · 422 vi phạm quy tắc nghiệp vụ.
