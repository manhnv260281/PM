# Thiết kế cơ sở dữ liệu (PostgreSQL)

Lược đồ được tạo bằng migration [`db/migrations/001_init.sql`](../db/migrations/001_init.sql). Công cụ `npm run db:migrate` áp dụng các file `*.sql` chưa chạy theo thứ tự tên và ghi vào bảng `schema_migrations` (mỗi file chạy trong một transaction).

```mermaid
erDiagram
  customer ||--o{ quotation : "đặt thầu"
  quotation ||--o{ quotation_line : "hạng mục"
  quotation |o--o| opportunity : "cơ hội"
  quotation |o--o| project_contract : "sinh hợp đồng"
  customer ||--o{ project_contract : ""
  project_contract |o--o{ project : ""
  project |o--o{ project : "dự án phụ"
  project ||--o{ wbs_task : "WBS"
  wbs_task |o--o{ wbs_task : "task con"
  wbs_task ||--o{ task_dependency : "predecessor"
  wbs_task ||--o{ resource_assignment : "phân bổ"
  worker ||--o{ resource_assignment : ""
  wbs_task ||--o{ progress_update : "nhật ký tiến độ"
  wbs_task ||--o{ quality_issue : "lỗi chất lượng"
  project ||--o{ project_forecast : "dự báo chi phí/doanh thu"
  project ||--|| project_budget : "ngân sách"
  project_budget ||--o{ budget_line : ""
  project_budget ||--o{ budget_revision : "điều chỉnh"
  budget_revision ||--o{ budget_revision_line : ""
  project ||--o{ project_transaction : "chi phí/doanh thu thực tế"
  app_user ||--o{ workflow_history : "thao tác"
```

## Nhóm bảng

| Nhóm | Bảng | Ghi chú |
|---|---|---|
| Hệ thống | `app_user`, `user_session`, `number_sequence`, `workflow_history`, `schema_migrations` | Vai trò `admin/pm/approver/staff`; dãy số BG-, DATM-, DAĐT-, MHD-, TLC-, GD-, NS-, NSĐC-, TT-; lịch sử workflow (Latest action taken) |
| Danh mục | `legal_entity`, `department`, `customer`, `worker`, `cost_category`, `unit`, `item`, `sales_tax_group`, `financial_dimension_value`, `forecast_model` | `cost_category.transaction_type` ∈ hour / item / expense / fee quyết định nhóm chi phí dùng cho loại dự báo nào |
| Đấu thầu | `opportunity`, `quotation`, `quotation_line` | Trạng thái hồ sơ: created → submitted → approved/rejected → sent → confirmed/lost |
| Hợp đồng & dự án | `project_contract`, `project` | Dự án phụ qua `parent_id`; `budget_control` (off/warn/block), `budget_auto_approve` |
| Kế hoạch & thi công | `wbs_task`, `task_dependency`, `resource_assignment`, `progress_update`, `quality_issue` | Mã WBS duy nhất trong dự án (UNIQUE DEFERRABLE để đánh lại mã trong 1 transaction) |
| Tài chính dự án | `project_forecast`, `project_budget`, `budget_line`, `budget_revision`, `budget_revision_line`, `project_transaction` | View `v_budget_line` tính tổng ngân sách = gốc + điều chỉnh đã duyệt và chi phí thực tế |

## Ràng buộc toàn vẹn quan trọng (được kiểm thử ở IT-DB-*)

- `wbs_task`: `finish_date >= start_date`; `percent_complete` 0–100; trạng thái `completed` ⇒ 100%.
- `project_forecast`: dự báo `item` bắt buộc `item_id`; dự báo chi phí bắt buộc `category`; số lượng > 0.
- `budget_line`: `original_amount + approved_revisions >= 0`; khóa duy nhất theo (ngân sách, loại, nhóm chi phí, task).
- `project_budget.project_id` UNIQUE – mỗi dự án một ngân sách, thay đổi qua điều chỉnh.
- Khóa ngoại giữ toàn vẹn (không xóa được khách hàng đã có hồ sơ thầu…); xóa dự án xóa dây chuyền WBS/dự báo/ngân sách.
- Dãy số chứng từ cấp bằng `UPDATE … RETURNING` (khóa dòng) nên an toàn khi tạo đồng thời (IT-DB-08).
