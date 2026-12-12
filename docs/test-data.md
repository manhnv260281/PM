# Dữ liệu test (seed)

Dữ liệu được nạp bằng `npm run db:reset` (môi trường dev) và tự động trước mỗi lần chạy kiểm thử (CSDL `pm_test`).

1. **Danh mục** – [`db/seed/01_master.sql`](../db/seed/01_master.sql): dãy số chứng từ, pháp nhân, phòng ban, nhóm chi phí, đơn vị tính, vật tư, thuế, chiều tài chính, mô hình dự báo, khách hàng, nhân sự.
2. **Tài khoản** – tạo trong [`src/seed.js`](../src/seed.js) (mật khẩu được băm scrypt).
3. **Dữ liệu demo nghiệp vụ** – tạo trong `src/seed.js` bằng cách **gọi chính API của ứng dụng**, nên mọi bản ghi đều đi qua đúng quy tắc nghiệp vụ (workflow, kiểm soát ngân sách, roll-up WBS…).

## Tài khoản

| Tài khoản | Mật khẩu | Vai trò | Quyền chính |
|---|---|---|---|
| `admin` | `Admin@123` | Quản trị | Toàn quyền |
| `thamntk` | `Pm@123` | Quản lý dự án (pm) | Lập hồ sơ thầu, dự án, WBS, phân bổ, dự báo, ngân sách, điều chỉnh |
| `quandh3` | `Approver@123` | Người duyệt (approver) | Duyệt / từ chối hồ sơ thầu, ngân sách, điều chỉnh ngân sách |
| `tuanba` | `Staff@123` | Nhân viên công trường (staff) | Cập nhật tiến độ, lỗi chất lượng, ghi nhận chi phí thực tế |

## Danh mục chính

| Nhóm chi phí | Tên | Loại giao dịch |
|---|---|---|
| CP001 | Chi phí nhân công trực tiếp | hour |
| CP002 | Chi phí giám sát, chỉ huy công trường | hour |
| CP055 | Thuê nhân công ngoài | hour |
| CP006 | Chi phí nguyên vật liệu chính | item |
| CP007 | Vật tư phụ, vật liệu luân chuyển | item |
| CP019 | Chi phí máy thi công | expense |
| CP030 | Chi phí vận chuyển | expense |
| CP040 | Chi phí chung | expense |
| CP041 | Chi phí lán trại, điện nước tạm | expense |

Khách hàng: `KH-000000001` Công ty CP Đầu tư Du lịch Hà Nội, `KH-000000002` Ban QLDA ĐTXD công trình giao thông Hải Phòng, `KH-000000003` Công ty TNHH BĐS Ánh Dương (prospect), `KH-000000004` Trường THPT Chu Văn An.

Nhân sự (8 người, pháp nhân `tlc`/`tl2`): Bùi Anh Tuấn, Nghiêm Xuân Bắc, Bùi Văn Trung, Mạc Hồng Linh (như prototype), Đỗ Hoàng Quân, Nguyễn Thị Kim Thắm, Trần Văn Hùng, Lê Đức Thịnh.

Vật tư: `MCT00001` Thép CB400, `MCT00002` Gói vật tư hoàn thiện (100.000.000 / 500.000.000 như prototype), `MCT00003` Xi măng PCB40, `MCT00004` Bê tông M300, `MCT00005` Cát vàng, `MCT00006` Gạch đặc A1, `MCT00007` Ván khuôn, `MCT00008` Dây thép buộc.

## Kịch bản dữ liệu demo (bám theo prototype)

| Đối tượng | Dữ liệu | Trạng thái |
|---|---|---|
| Hồ sơ thầu `BG-000012` "Dự án xây dựng - Thương mại" (KH-000000001) | 5 hạng mục, thuế OUT10%, có opportunity | Đã duyệt → gửi → khách hàng xác nhận → chuyển thành hợp đồng `MHD-00000001` và dự án `DATM-000002` |
| Hồ sơ thầu `BG-000013` "Cải tạo nhà lớp học 3 tầng" | 2 hạng mục | Chờ duyệt |
| Hồ sơ thầu `BG-000014` "Nhà điều hành dự án Ánh Dương" | 1 hạng mục | Đang lập |
| Dự án đầu tư nội bộ `DAĐT-000001` | 3 dự án phụ `-01`, `-02`, `-03` (kiểm soát ngân sách: chặn) | Created |
| WBS `DAĐT-000001-03` | 1 Mời thầu (56h/7 ngày) · 2 Thi công (320h/27 ngày) · 2.1 Thuê nhân công ngoài (104h/13 ngày) · 2.2 Tự thi công (216h/27 ngày) – **khớp số liệu prototype** | Created; đã phân bổ Bùi Anh Tuấn (hard book) và Bùi Văn Trung (soft book) |
| Dự án `DATM-000003` "Dự án xây dựng - Thương Mại 003" (HĐ `MHD-00000002` 550.000.000) | 6 task (có task cha), phân bổ hard/soft book, dự báo lương/vật tư MCT00002/chi phí chung/máy, mốc doanh thu TT lần 1 = 200.000.000 (đã xuất hóa đơn), TT lần 2 = 300.000.000 (chờ) | Ngân sách `NS-000001` đã duyệt bởi `quandh3`; tiến độ: 2 task hoàn thành, 1 task chậm 45% với **2 lỗi chất lượng cần khắc phục**; 4 giao dịch chi phí thực tế |
| Dự án `DATM-000007` "Dự án xây dựng - Thương Mại 007" | Ngân sách gốc 13.200.000 (CP001 1.200.000, CP019 2.000.000, CP006 10.000.000) | Đã duyệt; điều chỉnh `NSĐC-00001` +23.200.000 → **36.400.000** đang chờ submit (khớp prototype) |

Dữ liệu kiểm thử bổ sung do từng test case tự tạo (dự án, task, ngân sách… với tên ngẫu nhiên) để các test độc lập với nhau; CSDL kiểm thử được xóa và tạo lại ở đầu mỗi lần chạy.
