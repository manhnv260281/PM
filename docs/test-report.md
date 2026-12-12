# Báo cáo kết quả kiểm thử (Test report)

| Thông tin | Giá trị |
|---|---|
| Phần mềm | PM Xây lắp — Quản lý dự án ngành xây dựng, xây lắp |
| Thời điểm chạy | 17:12:36 12/12/2026 (giờ Việt Nam) |
| Môi trường | Node.js v22.23.5 · PostgreSQL 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1) · Linux 6.18.44-fc-v1607 · Chromium headless (Playwright) |
| Công cụ | Vitest 5.1.2 (JSON + JUnit reporter), Supertest 7.3.2, Playwright 1.63.0 |
| CSDL kiểm thử | Tạo lại từ đầu mỗi lần chạy: migration `db/migrations` + seed `db/seed` + dữ liệu demo `src/seed.js` |
| Tổng thời gian | 6.4 giây |

## 1. Tổng hợp

| Tổng số | Đạt | Không đạt | Bỏ qua | Tỷ lệ đạt |
|---|---|---|---|---|
| 182 | 182 | 0 | 0 | 100.0% |

**Kết luận:** Tất cả test case đều ĐẠT.

### Theo cấp độ kiểm thử

| Cấp độ | Số TC | Đạt | Không đạt |
|---|---|---|---|
| Kiểm thử đơn vị (Unit) | 27 | 27 | 0 |
| Kiểm thử API / tích hợp CSDL | 140 | 140 | 0 |
| Kiểm thử giao diện (E2E) | 15 | 15 | 0 |

### Theo chức năng

| Chức năng | Cấp độ | Số TC | Đạt | Không đạt |
|---|---|---|---|---|
| Lịch làm việc & tính ngày công | Unit | 11 | 11 | 0 |
| Thuật toán WBS (mã, roll-up, phụ thuộc) | Unit | 10 | 10 | 0 |
| Đánh số chứng từ | Unit | 1 | 1 | 0 |
| Bảo mật mật khẩu | Unit | 1 | 1 | 0 |
| Tính năng lực nguồn lực | Unit | 3 | 3 | 0 |
| Kiểm tra dữ liệu đầu vào | Unit | 1 | 1 | 0 |
| Xác thực & phân quyền | API | 10 | 10 | 0 |
| Danh mục (master data) | API | 6 | 6 | 0 |
| 1. Hồ sơ thầu | API | 17 | 17 | 0 |
| 2. Hợp đồng dự án | API | 2 | 2 | 0 |
| 2. Mã dự án & dự án phụ | API | 13 | 13 | 0 |
| 3. WBS & task | API | 11 | 11 | 0 |
| 4. Phân bổ nguồn lực | API | 12 | 12 | 0 |
| 5. Tiến độ & chất lượng | API | 9 | 9 | 0 |
| 6. Chi phí lương / vật tư / chi phí chung | API | 7 | 7 | 0 |
| 7. Doanh thu theo mốc thanh toán | API | 6 | 6 | 0 |
| 8. Lập & duyệt ngân sách | API | 9 | 9 | 0 |
| 9. Điều chỉnh ngân sách | API | 10 | 10 | 0 |
| Chi phí thực tế & kiểm soát ngân sách | API | 9 | 9 | 0 |
| 10. Báo cáo lãnh đạo | API | 5 | 5 | 0 |
| Ràng buộc CSDL PostgreSQL | API | 8 | 8 | 0 |
| Dữ liệu test (seed) | API | 6 | 6 | 0 |
| Giao diện web (trình duyệt) | E2E | 15 | 15 | 0 |

## 2. Độ phủ chức năng so với tài liệu giới thiệu & prototype

| Chức năng (prototype / PPT) | Màn hình | Test case chính |
|---|---|---|
| Tạo, phê duyệt, gửi, xác nhận hồ sơ thầu; tạo opportunity; chuyển thành dự án thương mại | 1. Hồ sơ thầu | IT-QT-01…17, E2E-03, E2E-04 |
| Lập hợp đồng dự án | 2. Mã dự án (tab Project contracts) | IT-CT-01…02, IT-QT-14 |
| Tạo mã dự án, dự án phụ theo hierarchy, sao chép, đóng dự án | 2. Mã dự án | IT-PRJ-01…13, E2E-05 |
| Tạo WBS, chia nhỏ hạng mục, predecessor, indent/outdent, lỗi lập lịch | 3. WBS & task | UT-WBS-*, UT-WD-*, IT-WBS-01…11, E2E-06 |
| Phân bổ nguồn lực: soft/hard book, tự động phân bổ, năng lực theo tuần | 4. Phân bổ nguồn lực | UT-RES-*, IT-RES-01…12, E2E-07 |
| Cập nhật tiến độ thi công & chất lượng, nghiệm thu, lỗi cần khắc phục | 5. Tiến độ & chất lượng | IT-PRG-01…09, E2E-08 |
| Kế hoạch chi phí lương, nguyên vật liệu, chi phí chung theo task | 6. Chi phí vật tư | IT-FC-01…07, E2E-09 |
| Kế hoạch doanh thu theo mốc thanh toán, chiều tài chính, xuất hóa đơn | 7. Doanh thu | IT-REV-01…06, E2E-10 |
| Lập ngân sách (import từ dự toán/manual), duyệt bởi người được phân quyền hoặc hệ thống tự duyệt | 8. Duyệt ngân sách | IT-BUD-01…09, E2E-11 |
| Điều chỉnh ngân sách: revision, submit workflow, duyệt/từ chối | 9. Điều chỉnh ngân sách | IT-REVS-01…10, E2E-12 |
| Kiểm soát chi phí thực tế theo ngân sách | 6. Chi phí vật tư (tab Chi phí thực tế) | IT-TRX-01…09 |
| Báo cáo lãnh đạo: Cost recognition, Cash position, KPI, phân tích chi phí, tổng hợp hóa đơn, cảnh báo | 10. Báo cáo | IT-RPT-01…05, E2E-13 |
| Phân quyền người dùng (PM, người duyệt, công trường, quản trị) | Toàn hệ thống | IT-AUTH-01…10, E2E-14 |

## 3. Chi tiết kết quả từng test case

| Mã | Chức năng | Kịch bản | Kết quả | Thời gian (ms) |
|---|---|---|---|---|
| UT-WD-01 | Lịch làm việc & tính ngày công | 23/06/2015 → 30/06/2015 (qua 1 Chủ nhật) → 7 ngày công | ✅ Đạt | 1 |
| UT-WD-02 | Lịch làm việc & tính ngày công | 01/07/2015 → 31/07/2015 → 27 ngày công (khớp prototype) | ✅ Đạt | 0 |
| UT-WD-03 | Lịch làm việc & tính ngày công | 01/07/2015 → 15/07/2015 → 13 ngày công | ✅ Đạt | 0 |
| UT-WD-04 | Lịch làm việc & tính ngày công | Cùng một ngày thứ Hai → 1; cùng một ngày Chủ nhật → 0 | ✅ Đạt | 0 |
| UT-WD-05 | Lịch làm việc & tính ngày công | Ngày kết thúc trước ngày bắt đầu → 0 | ✅ Đạt | 0 |
| UT-WD-06 | Lịch làm việc & tính ngày công | Khoảng dài 1 năm 2026 → 313 ngày công (365 - 52 Chủ nhật) | ✅ Đạt | 0 |
| UT-WD-07 | Lịch làm việc & tính ngày công | Effort mặc định = ngày công x 8h x số nguồn lực (7 x 8 x 1 = 56) | ✅ Đạt | 0 |
| UT-WD-08 | Lịch làm việc & tính ngày công | isWorkday: Chủ nhật là ngày nghỉ, thứ Bảy là ngày làm việc | ✅ Đạt | 0 |
| UT-WD-09 | Lịch làm việc & tính ngày công | addWorkdays: bắt đầu thứ Bảy + 2 ngày công → thứ Hai (bỏ qua Chủ nhật) | ✅ Đạt | 0 |
| UT-WD-10 | Lịch làm việc & tính ngày công | overlapWorkdays: hai khoảng giao nhau 1 tuần → 6 ngày công; không giao → 0 | ✅ Đạt | 0 |
| UT-WD-11 | Lịch làm việc & tính ngày công | parseDate: ngày không tồn tại (30/02) → lỗi | ✅ Đạt | 1 |
| UT-WBS-01 | Thuật toán WBS (mã, roll-up, phụ thuộc) | Đánh mã WBS phân cấp 1, 2, 2.1, 2.2 theo thứ tự | ✅ Đạt | 2 |
| UT-WBS-02 | Thuật toán WBS (mã, roll-up, phụ thuộc) | Đánh lại mã khi thứ tự thay đổi (sort_order thập phân) | ✅ Đạt | 0 |
| UT-WBS-03 | Thuật toán WBS (mã, roll-up, phụ thuộc) | Phát hiện vòng lặp phụ thuộc A→B→C→A | ✅ Đạt | 0 |
| UT-WBS-04 | Thuật toán WBS (mã, roll-up, phụ thuộc) | Roll-up task cha: start=min, finish=max, effort=tổng, duration=ngày công (prototype 320h/27 ngày) | ✅ Đạt | 1 |
| UT-WBS-05 | Thuật toán WBS (mã, roll-up, phụ thuộc) | Roll-up % hoàn thành theo bình quân gia quyền effort và trạng thái | ✅ Đạt | 0 |
| UT-WBS-06 | Thuật toán WBS (mã, roll-up, phụ thuộc) | Task cha hoàn thành khi mọi task con hoàn thành (100%) | ✅ Đạt | 0 |
| UT-WBS-07 | Thuật toán WBS (mã, roll-up, phụ thuộc) | Lỗi lập lịch: task bắt đầu trước khi predecessor kết thúc (FS) | ✅ Đạt | 1 |
| UT-WBS-08 | Thuật toán WBS (mã, roll-up, phụ thuộc) | Lỗi lập lịch: task nằm ngoài thời gian dự án | ✅ Đạt | 0 |
| UT-WBS-09 | Thuật toán WBS (mã, roll-up, phụ thuộc) | % hoàn thành dự án chỉ tính trên task lá | ✅ Đạt | 0 |
| UT-WBS-10 | Thuật toán WBS (mã, roll-up, phụ thuộc) | Lấy toàn bộ task hậu duệ | ✅ Đạt | 0 |
| UT-SEQ-01 | Đánh số chứng từ | Mã dự án phụ theo định dạng -## : DAĐT-000001 → DAĐT-000001-01 | ✅ Đạt | 1 |
| UT-PWD-01 | Bảo mật mật khẩu | Băm mật khẩu scrypt: đúng mật khẩu → true, sai → false, mỗi lần băm khác salt | ✅ Đạt | 125 |
| UT-RES-01 | Tính năng lực nguồn lực | Phân loại khả dụng: ≥75% Available, 50-75% Partial, <50% Booked | ✅ Đạt | 0 |
| UT-RES-02 | Tính năng lực nguồn lực | Phân bổ giờ theo tỷ lệ ngày công giao nhau | ✅ Đạt | 0 |
| UT-RES-03 | Tính năng lực nguồn lực | Chia khoảng thời gian theo tuần (Thứ 2 → Chủ nhật) và theo ngày | ✅ Đạt | 1 |
| UT-VAL-01 | Kiểm tra dữ liệu đầu vào | Kiểm tra dữ liệu: ngày sai định dạng → lỗi 400 kèm chi tiết trường | ✅ Đạt | 2 |
| IT-AUTH-01 | Xác thực & phân quyền | Đăng nhập đúng tài khoản → 200, trả token 64 ký tự và vai trò | ✅ Đạt | 76 |
| IT-AUTH-02 | Xác thực & phân quyền | Sai mật khẩu → 401 UNAUTHORIZED | ✅ Đạt | 39 |
| IT-AUTH-03 | Xác thực & phân quyền | Thiếu tên đăng nhập → 400 BAD_REQUEST | ✅ Đạt | 4 |
| IT-AUTH-04 | Xác thực & phân quyền | Gọi API không có token → 401 | ✅ Đạt | 2 |
| IT-AUTH-05 | Xác thực & phân quyền | Token giả mạo → 401 | ✅ Đạt | 3 |
| IT-AUTH-06 | Xác thực & phân quyền | /auth/me trả thông tin người dùng hiện tại | ✅ Đạt | 35 |
| IT-AUTH-07 | Xác thực & phân quyền | Đăng xuất → token bị vô hiệu hóa | ✅ Đạt | 42 |
| IT-AUTH-08 | Xác thực & phân quyền | Nhân viên (staff) không được tạo dự án → 403 FORBIDDEN | ✅ Đạt | 35 |
| IT-AUTH-09 | Xác thực & phân quyền | API không tồn tại → 404 JSON | ✅ Đạt | 3 |
| IT-AUTH-10 | Xác thực & phân quyền | JSON sai cú pháp → 400 BAD_JSON | ✅ Đạt | 2 |
| IT-MD-01 | Danh mục (master data) | Lấy danh mục nhóm chi phí có CP001, CP006, CP040 với loại giao dịch đúng | ✅ Đạt | 3 |
| IT-MD-02 | Danh mục (master data) | Danh mục không hỗ trợ → 404 | ✅ Đạt | 2 |
| IT-MD-03 | Danh mục (master data) | Tạo khách hàng mới → 201; trùng mã → 409 DUPLICATE | ✅ Đạt | 18 |
| IT-MD-04 | Danh mục (master data) | Sửa khách hàng → cập nhật tên | ✅ Đạt | 11 |
| IT-MD-05 | Danh mục (master data) | Tạo nhân sự với đơn giá giờ âm → 400 | ✅ Đạt | 36 |
| IT-MD-06 | Danh mục (master data) | Tạo vật tư mới với đơn vị không tồn tại → 409 FK_VIOLATION | ✅ Đạt | 3 |
| IT-QT-01 | 1. Hồ sơ thầu | Tạo hồ sơ thầu → mã BG-xxxxxx, trạng thái created, tính tổng giá vốn/giá bán/thuế | ✅ Đạt | 74 |
| IT-QT-02 | 1. Hồ sơ thầu | Thiếu tên hồ sơ → 400 | ✅ Đạt | 4 |
| IT-QT-03 | 1. Hồ sơ thầu | Gửi duyệt hồ sơ không có hạng mục → 422 | ✅ Đạt | 8 |
| IT-QT-04 | 1. Hồ sơ thầu | Dòng vật tư (CP006) không có mã vật tư → 422 | ✅ Đạt | 6 |
| IT-QT-05 | 1. Hồ sơ thầu | Số lượng dòng ≤ 0 → 400 | ✅ Đạt | 7 |
| IT-QT-06 | 1. Hồ sơ thầu | Quy trình đầy đủ: created → submitted → approved → sent → confirmed, lưu lịch sử | ✅ Đạt | 57 |
| IT-QT-07 | 1. Hồ sơ thầu | PM (không phải người duyệt) duyệt hồ sơ → 403 | ✅ Đạt | 9 |
| IT-QT-08 | 1. Hồ sơ thầu | Từ chối không nhập lý do → 422; có lý do → rejected, sửa lại → created | ✅ Đạt | 17 |
| IT-QT-09 | 1. Hồ sơ thầu | Sửa hồ sơ đã gửi duyệt → 422 (khóa chỉnh sửa) | ✅ Đạt | 13 |
| IT-QT-10 | 1. Hồ sơ thầu | Chuyển trạng thái sai thứ tự (send khi created) → 422 | ✅ Đạt | 8 |
| IT-QT-11 | 1. Hồ sơ thầu | Tạo opportunity cho hồ sơ; tạo lần 2 → 422; xác nhận → opportunity won | ✅ Đạt | 21 |
| IT-QT-12 | 1. Hồ sơ thầu | Thua thầu → status lost | ✅ Đạt | 15 |
| IT-QT-13 | 1. Hồ sơ thầu | Chuyển hồ sơ chưa xác nhận thành dự án → 422 | ✅ Đạt | 7 |
| IT-QT-14 | 1. Hồ sơ thầu | Chuyển hồ sơ đã xác nhận → tạo hợp đồng MHD + dự án DATM + dự báo chi phí; chuyển lần 2 → 422 | ✅ Đạt | 30 |
| IT-QT-15 | 1. Hồ sơ thầu | Xóa hồ sơ ở trạng thái created → 204; xóa hồ sơ đã duyệt → 422 | ✅ Đạt | 28 |
| IT-QT-16 | 1. Hồ sơ thầu | Tìm kiếm/lọc danh sách hồ sơ theo trạng thái và từ khóa | ✅ Đạt | 3 |
| IT-QT-17 | 1. Hồ sơ thầu | Nhân viên công trường không được tạo hồ sơ thầu → 403 | ✅ Đạt | 30 |
| IT-CT-01 | 2. Hợp đồng dự án | Tạo hợp đồng dự án → mã MHD-xxxxxxxx | ✅ Đạt | 85 |
| IT-CT-02 | 2. Hợp đồng dự án | Hợp đồng có ngày kết thúc trước ngày bắt đầu → 400 | ✅ Đạt | 4 |
| IT-PRJ-01 | 2. Mã dự án & dự án phụ | Tạo dự án TM tự sinh mã DATM-xxxxxx; dự án NB sinh mã DAĐT-xxxxxx | ✅ Đạt | 12 |
| IT-PRJ-02 | 2. Mã dự án & dự án phụ | Dự án thương mại không có khách hàng → 422 | ✅ Đạt | 3 |
| IT-PRJ-03 | 2. Mã dự án & dự án phụ | Ngày kết thúc trước ngày bắt đầu → 400 | ✅ Đạt | 3 |
| IT-PRJ-04 | 2. Mã dự án & dự án phụ | Trùng mã dự án nhập tay → 409 | ✅ Đạt | 8 |
| IT-PRJ-05 | 2. Mã dự án & dự án phụ | Khách hàng dự án khác khách hàng hợp đồng → 422 | ✅ Đạt | 6 |
| IT-PRJ-06 | 2. Mã dự án & dự án phụ | Tạo dự án phụ: mã cha + "-01", "-02"; dự án cha thành header | ✅ Đạt | 14 |
| IT-PRJ-07 | 2. Mã dự án & dự án phụ | Sao chép dự án kèm WBS, phụ thuộc và dời ngày theo ngày bắt đầu mới | ✅ Đạt | 25 |
| IT-PRJ-08 | 2. Mã dự án & dự án phụ | Chuyển trạng thái: created → finished (bỏ bước) → 422 | ✅ Đạt | 7 |
| IT-PRJ-09 | 2. Mã dự án & dự án phụ | Kết thúc dự án khi còn task chưa hoàn thành → 422 | ✅ Đạt | 21 |
| IT-PRJ-10 | 2. Mã dự án & dự án phụ | Đóng dự án hoàn chỉnh; sau khi đóng không được thêm task/sửa | ✅ Đạt | 21 |
| IT-PRJ-11 | 2. Mã dự án & dự án phụ | Không đóng được dự án còn lỗi chất lượng mở | ✅ Đạt | 19 |
| IT-PRJ-12 | 2. Mã dự án & dự án phụ | Xóa dự án: có dự án phụ → 422; dự án trống → 204 | ✅ Đạt | 14 |
| IT-PRJ-13 | 2. Mã dự án & dự án phụ | Cập nhật dự án (tên, kiểm soát ngân sách) | ✅ Đạt | 5 |
| IT-WBS-01 | 3. WBS & task | Tạo WBS giống prototype: tự tính duration/effort và roll-up task cha (320h, 27 ngày) | ✅ Đạt | 21 |
| IT-WBS-02 | 3. WBS & task | Ngày kết thúc trước ngày bắt đầu → 400 | ✅ Đạt | 4 |
| IT-WBS-03 | 3. WBS & task | Task bắt đầu trước ngày bắt đầu dự án → 422 | ✅ Đạt | 4 |
| IT-WBS-04 | 3. WBS & task | Phụ thuộc vòng lặp A→B, B→A → 422 | ✅ Đạt | 12 |
| IT-WBS-05 | 3. WBS & task | Predecessor thuộc dự án khác → 422 | ✅ Đạt | 12 |
| IT-WBS-06 | 3. WBS & task | Báo lỗi lập lịch khi task bắt đầu trước predecessor kết thúc | ✅ Đạt | 12 |
| IT-WBS-07 | 3. WBS & task | Indent: task 2 thành con của task 1 (mã 1.1); Outdent: trở lại cấp 1 | ✅ Đạt | 16 |
| IT-WBS-08 | 3. WBS & task | Indent task đầu tiên (không có task phía trên) → 422 | ✅ Đạt | 9 |
| IT-WBS-09 | 3. WBS & task | Xóa task cha xóa luôn task con và đánh lại mã WBS | ✅ Đạt | 18 |
| IT-WBS-10 | 3. WBS & task | Sửa ngày task → tự tính lại duration & effort; effort nhập tay được giữ | ✅ Đạt | 11 |
| IT-WBS-11 | 3. WBS & task | Nhân viên (staff) không được sửa WBS → 403 | ✅ Đạt | 40 |
| IT-RES-01 | 4. Phân bổ nguồn lực | Năng lực nhân sự 1 tuần (Thứ 2 - Thứ 7) = 48 giờ, chưa phân bổ → Available 100% | ✅ Đạt | 76 |
| IT-RES-02 | 4. Phân bổ nguồn lực | Lọc nhân sự theo phòng ban | ✅ Đạt | 4 |
| IT-RES-03 | 4. Phân bổ nguồn lực | Hard book mặc định = min(effort còn lại, giờ trống) và giảm khả dụng của nhân sự | ✅ Đạt | 23 |
| IT-RES-04 | 4. Phân bổ nguồn lực | Hard book vượt năng lực (nhân sự đã kín lịch) → 422 | ✅ Đạt | 24 |
| IT-RES-05 | 4. Phân bổ nguồn lực | Soft book vượt thời gian trống → cho phép nhưng trả cảnh báo | ✅ Đạt | 18 |
| IT-RES-06 | 4. Phân bổ nguồn lực | Số giờ phân bổ vượt effort của task → 422 | ✅ Đạt | 10 |
| IT-RES-07 | 4. Phân bổ nguồn lực | Phân bổ ngoài thời gian task → 422; trùng nhân sự trong cùng task → 422 | ✅ Đạt | 16 |
| IT-RES-08 | 4. Phân bổ nguồn lực | Tự động phân bổ chọn đủ số nguồn lực, chia đều effort | ✅ Đạt | 16 |
| IT-RES-09 | 4. Phân bổ nguồn lực | Hủy phân bổ → cancelled; hủy lần 2 → 422 | ✅ Đạt | 15 |
| IT-RES-10 | 4. Phân bổ nguồn lực | Chuyển soft book → hard book; hard book không đủ chỗ → 422 | ✅ Đạt | 21 |
| IT-RES-11 | 4. Phân bổ nguồn lực | Phân bổ cho task tổng hợp → 422 | ✅ Đạt | 12 |
| IT-RES-12 | 4. Phân bổ nguồn lực | Khoảng thời gian tra cứu không hợp lệ → 400 | ✅ Đạt | 6 |
| IT-PRG-01 | 5. Tiến độ & chất lượng | Cập nhật 65% in_process → dự án tự chuyển in_process, ghi nhật ký tiến độ | ✅ Đạt | 16 |
| IT-PRG-02 | 5. Tiến độ & chất lượng | % hoàn thành > 100 → 400 | ✅ Đạt | 7 |
| IT-PRG-03 | 5. Tiến độ & chất lượng | Trạng thái completed nhưng % < 100 → 422; 100% tự chuyển completed | ✅ Đạt | 10 |
| IT-PRG-04 | 5. Tiến độ & chất lượng | Cập nhật tiến độ trực tiếp cho task tổng hợp → 422 | ✅ Đạt | 11 |
| IT-PRG-05 | 5. Tiến độ & chất lượng | Roll-up tiến độ task cha theo effort con | ✅ Đạt | 20 |
| IT-PRG-06 | 5. Tiến độ & chất lượng | Nghiệm thu "accepted" khi task chưa hoàn thành → 422 | ✅ Đạt | 7 |
| IT-PRG-07 | 5. Tiến độ & chất lượng | Ghi nhận lỗi chất lượng → task chuyển rework; nghiệm thu accepted khi còn lỗi → 422; khắc phục xong → accepted | ✅ Đạt | 17 |
| IT-PRG-08 | 5. Tiến độ & chất lượng | Ngày hoàn thành thực tế trước ngày bắt đầu thực tế → 422 | ✅ Đạt | 7 |
| IT-PRG-09 | 5. Tiến độ & chất lượng | Người duyệt (approver) không được cập nhật tiến độ → 403 | ✅ Đạt | 35 |
| IT-FC-01 | 6. Chi phí lương / vật tư / chi phí chung | Dự báo vật tư lấy mặc định đơn giá, ĐVT, nhóm chi phí từ danh mục vật tư; mã GD-xxxxxxxx | ✅ Đạt | 10 |
| IT-FC-02 | 6. Chi phí lương / vật tư / chi phí chung | Dự báo vật tư thiếu mã vật tư → 422 | ✅ Đạt | 4 |
| IT-FC-03 | 6. Chi phí lương / vật tư / chi phí chung | Nhóm chi phí không đúng loại (CP006 cho dự báo lương) → 422 | ✅ Đạt | 5 |
| IT-FC-04 | 6. Chi phí lương / vật tư / chi phí chung | Dự báo lương theo nhân sự lấy đơn giá giờ công của nhân sự | ✅ Đạt | 6 |
| IT-FC-05 | 6. Chi phí lương / vật tư / chi phí chung | Lập chi phí lương từ phân bổ nhân sự (giờ x đơn giá); chạy lại không nhân đôi | ✅ Đạt | 14 |
| IT-FC-06 | 6. Chi phí lương / vật tư / chi phí chung | Sửa & xóa dự báo; lọc theo loại | ✅ Đạt | 15 |
| IT-FC-07 | 6. Chi phí lương / vật tư / chi phí chung | Task của dự án khác → 422 | ✅ Đạt | 13 |
| IT-REV-01 | 7. Doanh thu theo mốc thanh toán | Tạo mốc doanh thu TT lần 1, TT lần 2 với chiều tài chính | ✅ Đạt | 9 |
| IT-REV-02 | 7. Doanh thu theo mốc thanh toán | Mốc doanh thu thiếu mô tả hoặc giá trị ≤ 0 → 422 | ✅ Đạt | 10 |
| IT-REV-03 | 7. Doanh thu theo mốc thanh toán | Tổng các mốc vượt giá trị hợp đồng → 422 | ✅ Đạt | 12 |
| IT-REV-04 | 7. Doanh thu theo mốc thanh toán | Xuất hóa đơn mốc → invoiced + ghi nhận doanh thu thực tế; xuất lần 2 → 422; sửa/xóa mốc đã xuất → 422 | ✅ Đạt | 20 |
| IT-REV-05 | 7. Doanh thu theo mốc thanh toán | Xuất hóa đơn cho dự báo chi phí (không phải mốc doanh thu) → 422 | ✅ Đạt | 6 |
| IT-REV-06 | 7. Doanh thu theo mốc thanh toán | Nhân viên công trường không được lập mốc doanh thu → 403 | ✅ Đạt | 36 |
| IT-BUD-01 | 8. Lập & duyệt ngân sách | Tạo ngân sách từ dự báo: gộp theo loại + nhóm chi phí, mốc doanh thu thành dòng revenue | ✅ Đạt | 108 |
| IT-BUD-02 | 8. Lập & duyệt ngân sách | Mỗi dự án chỉ có 1 ngân sách → tạo lần 2: 422 | ✅ Đạt | 55 |
| IT-BUD-03 | 8. Lập & duyệt ngân sách | Gửi duyệt ngân sách rỗng → 422 | ✅ Đạt | 9 |
| IT-BUD-04 | 8. Lập & duyệt ngân sách | Quy trình: draft → submitted → approved (người duyệt), ghi người duyệt & lịch sử | ✅ Đạt | 17 |
| IT-BUD-05 | 8. Lập & duyệt ngân sách | Dự án cấu hình "hệ thống tự duyệt" → submit chuyển thẳng approved | ✅ Đạt | 11 |
| IT-BUD-06 | 8. Lập & duyệt ngân sách | Từ chối ngân sách bắt buộc lý do; sau khi từ chối được sửa dòng và gửi lại | ✅ Đạt | 25 |
| IT-BUD-07 | 8. Lập & duyệt ngân sách | Sửa dòng ngân sách đã duyệt → 422 | ✅ Đạt | 21 |
| IT-BUD-08 | 8. Lập & duyệt ngân sách | Dòng ngân sách sai loại nhóm chi phí → 422 | ✅ Đạt | 8 |
| IT-BUD-09 | 8. Lập & duyệt ngân sách | Duyệt ngân sách chưa gửi duyệt → 422 | ✅ Đạt | 14 |
| IT-REVS-01 | 9. Điều chỉnh ngân sách | Tạo điều chỉnh giống prototype: trước 13.200.000, điều chỉnh 23.200.000, mới 36.400.000 | ✅ Đạt | 30 |
| IT-REVS-02 | 9. Điều chỉnh ngân sách | Điều chỉnh khi ngân sách chưa duyệt → 422 | ✅ Đạt | 14 |
| IT-REVS-03 | 9. Điều chỉnh ngân sách | Submit → unapproved revisions tăng; duyệt → approved revisions, tổng ngân sách mới 36.400.000 | ✅ Đạt | 43 |
| IT-REVS-04 | 9. Điều chỉnh ngân sách | Từ chối điều chỉnh → hoàn lại unapproved revisions, ngân sách không đổi | ✅ Đạt | 30 |
| IT-REVS-05 | 9. Điều chỉnh ngân sách | Điều chỉnh giảm vượt ngân sách hiện có → 422 | ✅ Đạt | 16 |
| IT-REVS-06 | 9. Điều chỉnh ngân sách | Đang có điều chỉnh chưa hoàn tất → không tạo thêm (422) | ✅ Đạt | 21 |
| IT-REVS-07 | 9. Điều chỉnh ngân sách | Điều chỉnh thêm nhóm chi phí mới (CP030) → khi duyệt tạo dòng ngân sách mới | ✅ Đạt | 28 |
| IT-REVS-08 | 9. Điều chỉnh ngân sách | Sửa/xóa điều chỉnh đã submit → 422; điều chỉnh created sửa & xóa được | ✅ Đạt | 27 |
| IT-REVS-09 | 9. Điều chỉnh ngân sách | Dòng điều chỉnh giá trị 0 → 400 | ✅ Đạt | 14 |
| IT-REVS-10 | 9. Điều chỉnh ngân sách | Dự án tự duyệt: submit điều chỉnh → approved ngay | ✅ Đạt | 21 |
| IT-TRX-01 | Chi phí thực tế & kiểm soát ngân sách | Ghi nhận chi phí trong ngân sách → 201, không vượt | ✅ Đạt | 48 |
| IT-TRX-02 | Chi phí thực tế & kiểm soát ngân sách | Chế độ "block": vượt ngân sách còn lại → 422 kèm số còn lại | ✅ Đạt | 20 |
| IT-TRX-03 | Chi phí thực tế & kiểm soát ngân sách | Chế độ "warn": vượt ngân sách → vẫn ghi nhận, đánh dấu over_budget + cảnh báo; báo cáo có cảnh báo vượt | ✅ Đạt | 25 |
| IT-TRX-04 | Chi phí thực tế & kiểm soát ngân sách | Chi phí giờ công tự tính = số giờ x đơn giá nhân sự | ✅ Đạt | 18 |
| IT-TRX-05 | Chi phí thực tế & kiểm soát ngân sách | Chế độ "block" và nhóm chi phí không có trong ngân sách → 422 | ✅ Đạt | 16 |
| IT-TRX-06 | Chi phí thực tế & kiểm soát ngân sách | Ngân sách điều chỉnh được duyệt làm tăng hạn mức chi | ✅ Đạt | 29 |
| IT-TRX-07 | Chi phí thực tế & kiểm soát ngân sách | Dự án chưa triển khai (created) không ghi nhận chi phí → 422 | ✅ Đạt | 13 |
| IT-TRX-08 | Chi phí thực tế & kiểm soát ngân sách | Không có ngân sách duyệt + chế độ "warn" → ghi nhận kèm cảnh báo | ✅ Đạt | 6 |
| IT-TRX-09 | Chi phí thực tế & kiểm soát ngân sách | Không xóa được task đã phát sinh chi phí | ✅ Đạt | 24 |
| IT-RPT-01 | 10. Báo cáo lãnh đạo | Dashboard toàn công ty trả đủ các khối KPI, chi phí, dòng tiền, hóa đơn, cảnh báo | ✅ Đạt | 78 |
| IT-RPT-02 | 10. Báo cáo lãnh đạo | Dashboard dự án DATM-000003 (dữ liệu demo): chi phí thực tế, doanh thu, cảnh báo chất lượng | ✅ Đạt | 8 |
| IT-RPT-03 | 10. Báo cáo lãnh đạo | Dòng tiền lũy kế theo tháng = doanh thu - chi phí | ✅ Đạt | 6 |
| IT-RPT-04 | 10. Báo cáo lãnh đạo | Xuất báo cáo CSV (UTF-8 BOM, có tiêu đề tiếng Việt) | ✅ Đạt | 8 |
| IT-RPT-05 | 10. Báo cáo lãnh đạo | Cảnh báo điều chỉnh ngân sách chờ submit (DATM-000007) | ✅ Đạt | 9 |
| IT-DB-01 | Ràng buộc CSDL PostgreSQL | Có đủ các bảng nghiệp vụ chính, view v_budget_line và bảng schema_migrations | ✅ Đạt | 2 |
| IT-DB-02 | Ràng buộc CSDL PostgreSQL | CHECK: % hoàn thành ngoài 0-100 bị CSDL từ chối | ✅ Đạt | 2 |
| IT-DB-03 | Ràng buộc CSDL PostgreSQL | CHECK: task completed phải có 100% (ràng buộc mức CSDL) | ✅ Đạt | 6 |
| IT-DB-04 | Ràng buộc CSDL PostgreSQL | CHECK: ngày kết thúc task < ngày bắt đầu bị từ chối | ✅ Đạt | 5 |
| IT-DB-05 | Ràng buộc CSDL PostgreSQL | FK: không xóa được khách hàng đang có hồ sơ thầu | ✅ Đạt | 4 |
| IT-DB-06 | Ràng buộc CSDL PostgreSQL | UNIQUE: mã WBS không trùng trong cùng dự án (ràng buộc deferrable) | ✅ Đạt | 5 |
| IT-DB-07 | Ràng buộc CSDL PostgreSQL | Dự báo vật tư bắt buộc item_id (CHECK) | ✅ Đạt | 4 |
| IT-DB-08 | Ràng buộc CSDL PostgreSQL | Cấp số chứng từ đồng thời không trùng (10 hồ sơ thầu tạo song song) | ✅ Đạt | 58 |
| IT-SEED-01 | Dữ liệu test (seed) | Hồ sơ thầu BG-000012 "Dự án xây dựng - Thương mại" đã xác nhận và chuyển thành DATM-000002 / MHD-00000001 | ✅ Đạt | 1 |
| IT-SEED-02 | Dữ liệu test (seed) | Cây dự án DAĐT-000001 có 3 dự án phụ -01, -02, -03 | ✅ Đạt | 1 |
| IT-SEED-03 | Dữ liệu test (seed) | WBS DAĐT-000001-03 khớp prototype: 1 Mời thầu 56h/7d; 2 Thi công 320h/27d; 2.1 104h/13d; 2.2 216h/27d | ✅ Đạt | 1 |
| IT-SEED-04 | Dữ liệu test (seed) | Ngân sách DATM-000003 đã duyệt bởi quandh3; mốc doanh thu TT lần 1 = 200.000.000, TT lần 2 = 300.000.000 | ✅ Đạt | 44 |
| IT-SEED-05 | Dữ liệu test (seed) | DATM-000007: ngân sách 13.200.000 và điều chỉnh chờ submit 23.200.000 (mới 36.400.000) | ✅ Đạt | 6 |
| IT-SEED-06 | Dữ liệu test (seed) | 4 tài khoản với 4 vai trò: admin, pm, approver, staff | ✅ Đạt | 0 |
| E2E-01 | Giao diện web (trình duyệt) | Đăng nhập sai mật khẩu hiển thị thông báo lỗi | ✅ Đạt | 224 |
| E2E-02 | Giao diện web (trình duyệt) | Đăng nhập PM → hiển thị 10 chức năng trên thanh điều hướng theo prototype | ✅ Đạt | 240 |
| E2E-03 | Giao diện web (trình duyệt) | Tạo hồ sơ thầu mới, thêm hạng mục và gửi phê duyệt | ✅ Đạt | 453 |
| E2E-04 | Giao diện web (trình duyệt) | Người duyệt đăng nhập và duyệt hồ sơ thầu | ✅ Đạt | 434 |
| E2E-05 | Giao diện web (trình duyệt) | Màn hình Mã dự án: danh sách có DATM-000003, chọn dự án và tạo dự án phụ qua hộp thoại | ✅ Đạt | 564 |
| E2E-06 | Giao diện web (trình duyệt) | WBS: hiển thị cây task, thêm task mới với predecessor và tự tính effort | ✅ Đạt | 254 |
| E2E-07 | Giao diện web (trình duyệt) | Phân bổ nguồn lực: thanh năng lực nhân sự và phân bổ soft book qua hộp thoại | ✅ Đạt | 248 |
| E2E-08 | Giao diện web (trình duyệt) | Tiến độ & chất lượng: cập nhật 50% và ghi nhận lỗi chất lượng | ✅ Đạt | 331 |
| E2E-09 | Giao diện web (trình duyệt) | Chi phí vật tư: thêm forecast vật tư cho dự án DATM-000003 | ✅ Đạt | 230 |
| E2E-10 | Giao diện web (trình duyệt) | Doanh thu: hiển thị mốc TT lần 1 (Đã xuất), TT lần 2 (Chờ) | ✅ Đạt | 39 |
| E2E-11 | Giao diện web (trình duyệt) | Duyệt ngân sách: hiện thông báo "Latest action taken" và trạng thái Approved | ✅ Đạt | 41 |
| E2E-12 | Giao diện web (trình duyệt) | Điều chỉnh ngân sách DATM-000007: tổng trước 13.2M, điều chỉnh 23.2M, mới 36.4M → Submit | ✅ Đạt | 204 |
| E2E-13 | Giao diện web (trình duyệt) | Báo cáo lãnh đạo: 6 thẻ báo cáo, KPI tiến độ và bảng hiệu quả dự án | ✅ Đạt | 59 |
| E2E-14 | Giao diện web (trình duyệt) | Nhân viên công trường đăng nhập không thấy nút tạo/duyệt ngân sách nhưng xem được báo cáo | ✅ Đạt | 355 |
| E2E-15 | Giao diện web (trình duyệt) | Không phát sinh lỗi JavaScript trên trang trong toàn bộ kịch bản | ✅ Đạt | 0 |

## 4. Test case không đạt

Không có.

## 5. Lỗi phát hiện trong quá trình kiểm thử

Các lỗi dưới đây được phát hiện khi chạy dữ liệu seed và bộ kiểm thử tự động, đã sửa trong cùng nhánh phát triển và được kiểm thử lại (các test case tương ứng hiện đều đạt).

| Mã lỗi | Mức độ | Phát hiện bởi | Mô tả | Nguyên nhân | Cách khắc phục | Trạng thái |
|---|---|---|---|---|---|---|
| DEF-01 | Cao | Seed demo (duyệt ngân sách) | Duyệt ngân sách trả lỗi 500 | Tham số `$2` dùng đồng thời làm giá trị cột `varchar` và so sánh với chuỗi → PostgreSQL báo "inconsistent types deduced for parameter" | Ép kiểu tường minh `$2::varchar` trong câu lệnh UPDATE của duyệt ngân sách và điều chỉnh ngân sách | Đã sửa, đã kiểm thử lại (IT-BUD-04) |
| DEF-02 | Cao | IT-PRJ-08…13 | Tạo dự án mới bị lỗi 409 "Dữ liệu bị trùng" sau khi người dùng đã nhập tay mã DATM-000007 | Dãy số tự sinh không bỏ qua các mã đã được nhập tay | `nextNumber()` hỗ trợ kiểm tra trùng và tự nhảy sang số kế tiếp | Đã sửa, đã kiểm thử lại (IT-PRJ-01, IT-PRJ-04) |
| DEF-03 | Thấp | IT-QT-01 | Tổng giá trị hồ sơ thầu có thuế bị sai số dấu phẩy động (53,900,000.00000001) | Cộng số thực JavaScript không làm tròn | Làm tròn 2 chữ số thập phân khi tính tổng có thuế | Đã sửa, đã kiểm thử lại (IT-QT-01) |
| DEF-04 | Trung bình | IT-REVS-10 | Dự án cấu hình "hệ thống tự duyệt": submit điều chỉnh ngân sách trả lỗi 422 | Bước tự duyệt đọc lại trạng thái `created` từ CSDL vì chưa lưu trạng thái `submitted` | Lưu trạng thái `submitted` trước khi gọi bước tự duyệt | Đã sửa, đã kiểm thử lại (IT-REVS-10) |
| DEF-05 | Thấp | E2E-15 | Lỗi JavaScript "Cannot set properties of null" khi đổi hash URL ở màn hình đăng nhập | `renderScreen()` chạy khi chưa có khung ứng dụng | Bỏ qua vẽ màn hình khi chưa đăng nhập | Đã sửa, đã kiểm thử lại (E2E-15) |


---
*Báo cáo sinh tự động bởi `npm run test:report`. Kết quả gốc: `reports/vitest-results.json`, `reports/junit.xml`.*
