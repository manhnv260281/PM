# Danh sách test case

> Sinh tự động từ mã nguồn kiểm thử bởi `npm run test:report` — mỗi test case tương ứng một hàm `it()` có cùng mã ID.

Tổng số: **182** test case (Unit: 27, API/tích hợp: 140, E2E giao diện: 15).

Quy ước mã: `UT-*` kiểm thử đơn vị, `IT-*` kiểm thử API/tích hợp với PostgreSQL thật, `E2E-*` kiểm thử giao diện trên trình duyệt Chromium.
Loại: *Hợp lệ* = luồng nghiệp vụ đúng; *Ngoại lệ* = dữ liệu sai, vi phạm quy tắc nghiệp vụ hoặc phân quyền (hệ thống phải chặn).

Điều kiện tiên quyết chung: CSDL kiểm thử được tạo mới bằng migration + dữ liệu seed (xem `docs/test-data.md`); người dùng đăng nhập theo vai trò ghi trong kịch bản (mặc định: `thamntk` – quản lý dự án).


## Lịch làm việc & tính ngày công (Unit)

File: `tests/unit/workdays.test.js`

| Mã | Loại | Kịch bản kiểm thử → kết quả mong đợi |
|---|---|---|
| UT-WD-01 | Hợp lệ | 23/06/2015 → 30/06/2015 (qua 1 Chủ nhật) → 7 ngày công |
| UT-WD-02 | Hợp lệ | 01/07/2015 → 31/07/2015 → 27 ngày công (khớp prototype) |
| UT-WD-03 | Hợp lệ | 01/07/2015 → 15/07/2015 → 13 ngày công |
| UT-WD-04 | Hợp lệ | Cùng một ngày thứ Hai → 1; cùng một ngày Chủ nhật → 0 |
| UT-WD-05 | Hợp lệ | Ngày kết thúc trước ngày bắt đầu → 0 |
| UT-WD-06 | Hợp lệ | Khoảng dài 1 năm 2026 → 313 ngày công (365 - 52 Chủ nhật) |
| UT-WD-07 | Hợp lệ | Effort mặc định = ngày công x 8h x số nguồn lực (7 x 8 x 1 = 56) |
| UT-WD-08 | Hợp lệ | isWorkday: Chủ nhật là ngày nghỉ, thứ Bảy là ngày làm việc |
| UT-WD-09 | Hợp lệ | addWorkdays: bắt đầu thứ Bảy + 2 ngày công → thứ Hai (bỏ qua Chủ nhật) |
| UT-WD-10 | Hợp lệ | overlapWorkdays: hai khoảng giao nhau 1 tuần → 6 ngày công; không giao → 0 |
| UT-WD-11 | Ngoại lệ | parseDate: ngày không tồn tại (30/02) → lỗi |

## Thuật toán WBS (mã, roll-up, phụ thuộc) (Unit)

File: `tests/unit/wbs.test.js`

| Mã | Loại | Kịch bản kiểm thử → kết quả mong đợi |
|---|---|---|
| UT-WBS-01 | Hợp lệ | Đánh mã WBS phân cấp 1, 2, 2.1, 2.2 theo thứ tự |
| UT-WBS-02 | Hợp lệ | Đánh lại mã khi thứ tự thay đổi (sort_order thập phân) |
| UT-WBS-03 | Hợp lệ | Phát hiện vòng lặp phụ thuộc A→B→C→A |
| UT-WBS-04 | Hợp lệ | Roll-up task cha: start=min, finish=max, effort=tổng, duration=ngày công (prototype 320h/27 ngày) |
| UT-WBS-05 | Hợp lệ | Roll-up % hoàn thành theo bình quân gia quyền effort và trạng thái |
| UT-WBS-06 | Hợp lệ | Task cha hoàn thành khi mọi task con hoàn thành (100%) |
| UT-WBS-07 | Ngoại lệ | Lỗi lập lịch: task bắt đầu trước khi predecessor kết thúc (FS) |
| UT-WBS-08 | Ngoại lệ | Lỗi lập lịch: task nằm ngoài thời gian dự án |
| UT-WBS-09 | Hợp lệ | % hoàn thành dự án chỉ tính trên task lá |
| UT-WBS-10 | Hợp lệ | Lấy toàn bộ task hậu duệ |

## Đánh số chứng từ (Unit)

File: `tests/unit/misc.test.js`

| Mã | Loại | Kịch bản kiểm thử → kết quả mong đợi |
|---|---|---|
| UT-SEQ-01 | Hợp lệ | Mã dự án phụ theo định dạng -## : DAĐT-000001 → DAĐT-000001-01 |

## Bảo mật mật khẩu (Unit)

File: `tests/unit/misc.test.js`

| Mã | Loại | Kịch bản kiểm thử → kết quả mong đợi |
|---|---|---|
| UT-PWD-01 | Ngoại lệ | Băm mật khẩu scrypt: đúng mật khẩu → true, sai → false, mỗi lần băm khác salt |

## Tính năng lực nguồn lực (Unit)

File: `tests/unit/misc.test.js`

| Mã | Loại | Kịch bản kiểm thử → kết quả mong đợi |
|---|---|---|
| UT-RES-01 | Hợp lệ | Phân loại khả dụng: ≥75% Available, 50-75% Partial, <50% Booked |
| UT-RES-02 | Hợp lệ | Phân bổ giờ theo tỷ lệ ngày công giao nhau |
| UT-RES-03 | Hợp lệ | Chia khoảng thời gian theo tuần (Thứ 2 → Chủ nhật) và theo ngày |

## Kiểm tra dữ liệu đầu vào (Unit)

File: `tests/unit/misc.test.js`

| Mã | Loại | Kịch bản kiểm thử → kết quả mong đợi |
|---|---|---|
| UT-VAL-01 | Ngoại lệ | Kiểm tra dữ liệu: ngày sai định dạng → lỗi 400 kèm chi tiết trường |

## Xác thực & phân quyền (API)

File: `tests/api/auth-master.test.js`

| Mã | Loại | Kịch bản kiểm thử → kết quả mong đợi |
|---|---|---|
| IT-AUTH-01 | Hợp lệ | Đăng nhập đúng tài khoản → 200, trả token 64 ký tự và vai trò |
| IT-AUTH-02 | Ngoại lệ | Sai mật khẩu → 401 UNAUTHORIZED |
| IT-AUTH-03 | Ngoại lệ | Thiếu tên đăng nhập → 400 BAD_REQUEST |
| IT-AUTH-04 | Ngoại lệ | Gọi API không có token → 401 |
| IT-AUTH-05 | Ngoại lệ | Token giả mạo → 401 |
| IT-AUTH-06 | Hợp lệ | /auth/me trả thông tin người dùng hiện tại |
| IT-AUTH-07 | Hợp lệ | Đăng xuất → token bị vô hiệu hóa |
| IT-AUTH-08 | Ngoại lệ | Nhân viên (staff) không được tạo dự án → 403 FORBIDDEN |
| IT-AUTH-09 | Ngoại lệ | API không tồn tại → 404 JSON |
| IT-AUTH-10 | Ngoại lệ | JSON sai cú pháp → 400 BAD_JSON |

## Danh mục (master data) (API)

File: `tests/api/auth-master.test.js`

| Mã | Loại | Kịch bản kiểm thử → kết quả mong đợi |
|---|---|---|
| IT-MD-01 | Hợp lệ | Lấy danh mục nhóm chi phí có CP001, CP006, CP040 với loại giao dịch đúng |
| IT-MD-02 | Ngoại lệ | Danh mục không hỗ trợ → 404 |
| IT-MD-03 | Ngoại lệ | Tạo khách hàng mới → 201; trùng mã → 409 DUPLICATE |
| IT-MD-04 | Hợp lệ | Sửa khách hàng → cập nhật tên |
| IT-MD-05 | Ngoại lệ | Tạo nhân sự với đơn giá giờ âm → 400 |
| IT-MD-06 | Ngoại lệ | Tạo vật tư mới với đơn vị không tồn tại → 409 FK_VIOLATION |

## 1. Hồ sơ thầu (API)

File: `tests/api/quotation.test.js`

| Mã | Loại | Kịch bản kiểm thử → kết quả mong đợi |
|---|---|---|
| IT-QT-01 | Hợp lệ | Tạo hồ sơ thầu → mã BG-xxxxxx, trạng thái created, tính tổng giá vốn/giá bán/thuế |
| IT-QT-02 | Ngoại lệ | Thiếu tên hồ sơ → 400 |
| IT-QT-03 | Ngoại lệ | Gửi duyệt hồ sơ không có hạng mục → 422 |
| IT-QT-04 | Ngoại lệ | Dòng vật tư (CP006) không có mã vật tư → 422 |
| IT-QT-05 | Ngoại lệ | Số lượng dòng ≤ 0 → 400 |
| IT-QT-06 | Hợp lệ | Quy trình đầy đủ: created → submitted → approved → sent → confirmed, lưu lịch sử |
| IT-QT-07 | Ngoại lệ | PM (không phải người duyệt) duyệt hồ sơ → 403 |
| IT-QT-08 | Ngoại lệ | Từ chối không nhập lý do → 422; có lý do → rejected, sửa lại → created |
| IT-QT-09 | Ngoại lệ | Sửa hồ sơ đã gửi duyệt → 422 (khóa chỉnh sửa) |
| IT-QT-10 | Ngoại lệ | Chuyển trạng thái sai thứ tự (send khi created) → 422 |
| IT-QT-11 | Ngoại lệ | Tạo opportunity cho hồ sơ; tạo lần 2 → 422; xác nhận → opportunity won |
| IT-QT-12 | Hợp lệ | Thua thầu → status lost |
| IT-QT-13 | Ngoại lệ | Chuyển hồ sơ chưa xác nhận thành dự án → 422 |
| IT-QT-14 | Ngoại lệ | Chuyển hồ sơ đã xác nhận → tạo hợp đồng MHD + dự án DATM + dự báo chi phí; chuyển lần 2 → 422 |
| IT-QT-15 | Ngoại lệ | Xóa hồ sơ ở trạng thái created → 204; xóa hồ sơ đã duyệt → 422 |
| IT-QT-16 | Hợp lệ | Tìm kiếm/lọc danh sách hồ sơ theo trạng thái và từ khóa |
| IT-QT-17 | Ngoại lệ | Nhân viên công trường không được tạo hồ sơ thầu → 403 |

## 2. Hợp đồng dự án (API)

File: `tests/api/project-wbs.test.js`

| Mã | Loại | Kịch bản kiểm thử → kết quả mong đợi |
|---|---|---|
| IT-CT-01 | Hợp lệ | Tạo hợp đồng dự án → mã MHD-xxxxxxxx |
| IT-CT-02 | Ngoại lệ | Hợp đồng có ngày kết thúc trước ngày bắt đầu → 400 |

## 2. Mã dự án & dự án phụ (API)

File: `tests/api/project-wbs.test.js`

| Mã | Loại | Kịch bản kiểm thử → kết quả mong đợi |
|---|---|---|
| IT-PRJ-01 | Hợp lệ | Tạo dự án TM tự sinh mã DATM-xxxxxx; dự án NB sinh mã DAĐT-xxxxxx |
| IT-PRJ-02 | Ngoại lệ | Dự án thương mại không có khách hàng → 422 |
| IT-PRJ-03 | Ngoại lệ | Ngày kết thúc trước ngày bắt đầu → 400 |
| IT-PRJ-04 | Ngoại lệ | Trùng mã dự án nhập tay → 409 |
| IT-PRJ-05 | Ngoại lệ | Khách hàng dự án khác khách hàng hợp đồng → 422 |
| IT-PRJ-06 | Hợp lệ | Tạo dự án phụ: mã cha + "-01", "-02"; dự án cha thành header |
| IT-PRJ-07 | Hợp lệ | Sao chép dự án kèm WBS, phụ thuộc và dời ngày theo ngày bắt đầu mới |
| IT-PRJ-08 | Ngoại lệ | Chuyển trạng thái: created → finished (bỏ bước) → 422 |
| IT-PRJ-09 | Ngoại lệ | Kết thúc dự án khi còn task chưa hoàn thành → 422 |
| IT-PRJ-10 | Ngoại lệ | Đóng dự án hoàn chỉnh; sau khi đóng không được thêm task/sửa |
| IT-PRJ-11 | Ngoại lệ | Không đóng được dự án còn lỗi chất lượng mở |
| IT-PRJ-12 | Ngoại lệ | Xóa dự án: có dự án phụ → 422; dự án trống → 204 |
| IT-PRJ-13 | Hợp lệ | Cập nhật dự án (tên, kiểm soát ngân sách) |

## 3. WBS & task (API)

File: `tests/api/project-wbs.test.js`

| Mã | Loại | Kịch bản kiểm thử → kết quả mong đợi |
|---|---|---|
| IT-WBS-01 | Hợp lệ | Tạo WBS giống prototype: tự tính duration/effort và roll-up task cha (320h, 27 ngày) |
| IT-WBS-02 | Ngoại lệ | Ngày kết thúc trước ngày bắt đầu → 400 |
| IT-WBS-03 | Ngoại lệ | Task bắt đầu trước ngày bắt đầu dự án → 422 |
| IT-WBS-04 | Ngoại lệ | Phụ thuộc vòng lặp A→B, B→A → 422 |
| IT-WBS-05 | Ngoại lệ | Predecessor thuộc dự án khác → 422 |
| IT-WBS-06 | Ngoại lệ | Báo lỗi lập lịch khi task bắt đầu trước predecessor kết thúc |
| IT-WBS-07 | Hợp lệ | Indent: task 2 thành con của task 1 (mã 1.1); Outdent: trở lại cấp 1 |
| IT-WBS-08 | Ngoại lệ | Indent task đầu tiên (không có task phía trên) → 422 |
| IT-WBS-09 | Hợp lệ | Xóa task cha xóa luôn task con và đánh lại mã WBS |
| IT-WBS-10 | Hợp lệ | Sửa ngày task → tự tính lại duration & effort; effort nhập tay được giữ |
| IT-WBS-11 | Ngoại lệ | Nhân viên (staff) không được sửa WBS → 403 |

## 4. Phân bổ nguồn lực (API)

File: `tests/api/resource-forecast.test.js`

| Mã | Loại | Kịch bản kiểm thử → kết quả mong đợi |
|---|---|---|
| IT-RES-01 | Hợp lệ | Năng lực nhân sự 1 tuần (Thứ 2 - Thứ 7) = 48 giờ, chưa phân bổ → Available 100% |
| IT-RES-02 | Hợp lệ | Lọc nhân sự theo phòng ban |
| IT-RES-03 | Hợp lệ | Hard book mặc định = min(effort còn lại, giờ trống) và giảm khả dụng của nhân sự |
| IT-RES-04 | Ngoại lệ | Hard book vượt năng lực (nhân sự đã kín lịch) → 422 |
| IT-RES-05 | Ngoại lệ | Soft book vượt thời gian trống → cho phép nhưng trả cảnh báo |
| IT-RES-06 | Ngoại lệ | Số giờ phân bổ vượt effort của task → 422 |
| IT-RES-07 | Ngoại lệ | Phân bổ ngoài thời gian task → 422; trùng nhân sự trong cùng task → 422 |
| IT-RES-08 | Hợp lệ | Tự động phân bổ chọn đủ số nguồn lực, chia đều effort |
| IT-RES-09 | Ngoại lệ | Hủy phân bổ → cancelled; hủy lần 2 → 422 |
| IT-RES-10 | Ngoại lệ | Chuyển soft book → hard book; hard book không đủ chỗ → 422 |
| IT-RES-11 | Ngoại lệ | Phân bổ cho task tổng hợp → 422 |
| IT-RES-12 | Ngoại lệ | Khoảng thời gian tra cứu không hợp lệ → 400 |

## 5. Tiến độ & chất lượng (API)

File: `tests/api/project-wbs.test.js`

| Mã | Loại | Kịch bản kiểm thử → kết quả mong đợi |
|---|---|---|
| IT-PRG-01 | Hợp lệ | Cập nhật 65% in_process → dự án tự chuyển in_process, ghi nhật ký tiến độ |
| IT-PRG-02 | Ngoại lệ | % hoàn thành > 100 → 400 |
| IT-PRG-03 | Ngoại lệ | Trạng thái completed nhưng % < 100 → 422; 100% tự chuyển completed |
| IT-PRG-04 | Ngoại lệ | Cập nhật tiến độ trực tiếp cho task tổng hợp → 422 |
| IT-PRG-05 | Hợp lệ | Roll-up tiến độ task cha theo effort con |
| IT-PRG-06 | Ngoại lệ | Nghiệm thu "accepted" khi task chưa hoàn thành → 422 |
| IT-PRG-07 | Ngoại lệ | Ghi nhận lỗi chất lượng → task chuyển rework; nghiệm thu accepted khi còn lỗi → 422; khắc phục xong → accepted |
| IT-PRG-08 | Ngoại lệ | Ngày hoàn thành thực tế trước ngày bắt đầu thực tế → 422 |
| IT-PRG-09 | Ngoại lệ | Người duyệt (approver) không được cập nhật tiến độ → 403 |

## 6. Chi phí lương / vật tư / chi phí chung (API)

File: `tests/api/resource-forecast.test.js`

| Mã | Loại | Kịch bản kiểm thử → kết quả mong đợi |
|---|---|---|
| IT-FC-01 | Hợp lệ | Dự báo vật tư lấy mặc định đơn giá, ĐVT, nhóm chi phí từ danh mục vật tư; mã GD-xxxxxxxx |
| IT-FC-02 | Ngoại lệ | Dự báo vật tư thiếu mã vật tư → 422 |
| IT-FC-03 | Ngoại lệ | Nhóm chi phí không đúng loại (CP006 cho dự báo lương) → 422 |
| IT-FC-04 | Hợp lệ | Dự báo lương theo nhân sự lấy đơn giá giờ công của nhân sự |
| IT-FC-05 | Hợp lệ | Lập chi phí lương từ phân bổ nhân sự (giờ x đơn giá); chạy lại không nhân đôi |
| IT-FC-06 | Hợp lệ | Sửa & xóa dự báo; lọc theo loại |
| IT-FC-07 | Ngoại lệ | Task của dự án khác → 422 |

## 7. Doanh thu theo mốc thanh toán (API)

File: `tests/api/resource-forecast.test.js`

| Mã | Loại | Kịch bản kiểm thử → kết quả mong đợi |
|---|---|---|
| IT-REV-01 | Hợp lệ | Tạo mốc doanh thu TT lần 1, TT lần 2 với chiều tài chính |
| IT-REV-02 | Ngoại lệ | Mốc doanh thu thiếu mô tả hoặc giá trị ≤ 0 → 422 |
| IT-REV-03 | Ngoại lệ | Tổng các mốc vượt giá trị hợp đồng → 422 |
| IT-REV-04 | Ngoại lệ | Xuất hóa đơn mốc → invoiced + ghi nhận doanh thu thực tế; xuất lần 2 → 422; sửa/xóa mốc đã xuất → 422 |
| IT-REV-05 | Ngoại lệ | Xuất hóa đơn cho dự báo chi phí (không phải mốc doanh thu) → 422 |
| IT-REV-06 | Ngoại lệ | Nhân viên công trường không được lập mốc doanh thu → 403 |

## 8. Lập & duyệt ngân sách (API)

File: `tests/api/budget.test.js`

| Mã | Loại | Kịch bản kiểm thử → kết quả mong đợi |
|---|---|---|
| IT-BUD-01 | Hợp lệ | Tạo ngân sách từ dự báo: gộp theo loại + nhóm chi phí, mốc doanh thu thành dòng revenue |
| IT-BUD-02 | Ngoại lệ | Mỗi dự án chỉ có 1 ngân sách → tạo lần 2: 422 |
| IT-BUD-03 | Ngoại lệ | Gửi duyệt ngân sách rỗng → 422 |
| IT-BUD-04 | Hợp lệ | Quy trình: draft → submitted → approved (người duyệt), ghi người duyệt & lịch sử |
| IT-BUD-05 | Hợp lệ | Dự án cấu hình "hệ thống tự duyệt" → submit chuyển thẳng approved |
| IT-BUD-06 | Hợp lệ | Từ chối ngân sách bắt buộc lý do; sau khi từ chối được sửa dòng và gửi lại |
| IT-BUD-07 | Ngoại lệ | Sửa dòng ngân sách đã duyệt → 422 |
| IT-BUD-08 | Ngoại lệ | Dòng ngân sách sai loại nhóm chi phí → 422 |
| IT-BUD-09 | Ngoại lệ | Duyệt ngân sách chưa gửi duyệt → 422 |

## 9. Điều chỉnh ngân sách (API)

File: `tests/api/budget.test.js`

| Mã | Loại | Kịch bản kiểm thử → kết quả mong đợi |
|---|---|---|
| IT-REVS-01 | Ngoại lệ | Tạo điều chỉnh giống prototype: trước 13.200.000, điều chỉnh 23.200.000, mới 36.400.000 |
| IT-REVS-02 | Ngoại lệ | Điều chỉnh khi ngân sách chưa duyệt → 422 |
| IT-REVS-03 | Ngoại lệ | Submit → unapproved revisions tăng; duyệt → approved revisions, tổng ngân sách mới 36.400.000 |
| IT-REVS-04 | Hợp lệ | Từ chối điều chỉnh → hoàn lại unapproved revisions, ngân sách không đổi |
| IT-REVS-05 | Ngoại lệ | Điều chỉnh giảm vượt ngân sách hiện có → 422 |
| IT-REVS-06 | Ngoại lệ | Đang có điều chỉnh chưa hoàn tất → không tạo thêm (422) |
| IT-REVS-07 | Hợp lệ | Điều chỉnh thêm nhóm chi phí mới (CP030) → khi duyệt tạo dòng ngân sách mới |
| IT-REVS-08 | Ngoại lệ | Sửa/xóa điều chỉnh đã submit → 422; điều chỉnh created sửa & xóa được |
| IT-REVS-09 | Ngoại lệ | Dòng điều chỉnh giá trị 0 → 400 |
| IT-REVS-10 | Hợp lệ | Dự án tự duyệt: submit điều chỉnh → approved ngay |

## Chi phí thực tế & kiểm soát ngân sách (API)

File: `tests/api/budget.test.js`

| Mã | Loại | Kịch bản kiểm thử → kết quả mong đợi |
|---|---|---|
| IT-TRX-01 | Ngoại lệ | Ghi nhận chi phí trong ngân sách → 201, không vượt |
| IT-TRX-02 | Ngoại lệ | Chế độ "block": vượt ngân sách còn lại → 422 kèm số còn lại |
| IT-TRX-03 | Ngoại lệ | Chế độ "warn": vượt ngân sách → vẫn ghi nhận, đánh dấu over_budget + cảnh báo; báo cáo có cảnh báo vượt |
| IT-TRX-04 | Hợp lệ | Chi phí giờ công tự tính = số giờ x đơn giá nhân sự |
| IT-TRX-05 | Ngoại lệ | Chế độ "block" và nhóm chi phí không có trong ngân sách → 422 |
| IT-TRX-06 | Hợp lệ | Ngân sách điều chỉnh được duyệt làm tăng hạn mức chi |
| IT-TRX-07 | Ngoại lệ | Dự án chưa triển khai (created) không ghi nhận chi phí → 422 |
| IT-TRX-08 | Hợp lệ | Không có ngân sách duyệt + chế độ "warn" → ghi nhận kèm cảnh báo |
| IT-TRX-09 | Ngoại lệ | Không xóa được task đã phát sinh chi phí |

## 10. Báo cáo lãnh đạo (API)

File: `tests/api/report-db-seed.test.js`

| Mã | Loại | Kịch bản kiểm thử → kết quả mong đợi |
|---|---|---|
| IT-RPT-01 | Hợp lệ | Dashboard toàn công ty trả đủ các khối KPI, chi phí, dòng tiền, hóa đơn, cảnh báo |
| IT-RPT-02 | Hợp lệ | Dashboard dự án DATM-000003 (dữ liệu demo): chi phí thực tế, doanh thu, cảnh báo chất lượng |
| IT-RPT-03 | Hợp lệ | Dòng tiền lũy kế theo tháng = doanh thu - chi phí |
| IT-RPT-04 | Hợp lệ | Xuất báo cáo CSV (UTF-8 BOM, có tiêu đề tiếng Việt) |
| IT-RPT-05 | Hợp lệ | Cảnh báo điều chỉnh ngân sách chờ submit (DATM-000007) |

## Ràng buộc CSDL PostgreSQL (API)

File: `tests/api/report-db-seed.test.js`

| Mã | Loại | Kịch bản kiểm thử → kết quả mong đợi |
|---|---|---|
| IT-DB-01 | Hợp lệ | Có đủ các bảng nghiệp vụ chính, view v_budget_line và bảng schema_migrations |
| IT-DB-02 | Hợp lệ | CHECK: % hoàn thành ngoài 0-100 bị CSDL từ chối |
| IT-DB-03 | Hợp lệ | CHECK: task completed phải có 100% (ràng buộc mức CSDL) |
| IT-DB-04 | Hợp lệ | CHECK: ngày kết thúc task < ngày bắt đầu bị từ chối |
| IT-DB-05 | Ngoại lệ | FK: không xóa được khách hàng đang có hồ sơ thầu |
| IT-DB-06 | Hợp lệ | UNIQUE: mã WBS không trùng trong cùng dự án (ràng buộc deferrable) |
| IT-DB-07 | Hợp lệ | Dự báo vật tư bắt buộc item_id (CHECK) |
| IT-DB-08 | Hợp lệ | Cấp số chứng từ đồng thời không trùng (10 hồ sơ thầu tạo song song) |

## Dữ liệu test (seed) (API)

File: `tests/api/report-db-seed.test.js`

| Mã | Loại | Kịch bản kiểm thử → kết quả mong đợi |
|---|---|---|
| IT-SEED-01 | Hợp lệ | Hồ sơ thầu BG-000012 "Dự án xây dựng - Thương mại" đã xác nhận và chuyển thành DATM-000002 / MHD-00000001 |
| IT-SEED-02 | Hợp lệ | Cây dự án DAĐT-000001 có 3 dự án phụ -01, -02, -03 |
| IT-SEED-03 | Hợp lệ | WBS DAĐT-000001-03 khớp prototype: 1 Mời thầu 56h/7d; 2 Thi công 320h/27d; 2.1 104h/13d; 2.2 216h/27d |
| IT-SEED-04 | Hợp lệ | Ngân sách DATM-000003 đã duyệt bởi quandh3; mốc doanh thu TT lần 1 = 200.000.000, TT lần 2 = 300.000.000 |
| IT-SEED-05 | Ngoại lệ | DATM-000007: ngân sách 13.200.000 và điều chỉnh chờ submit 23.200.000 (mới 36.400.000) |
| IT-SEED-06 | Hợp lệ | 4 tài khoản với 4 vai trò: admin, pm, approver, staff |

## Giao diện web (trình duyệt) (E2E)

File: `tests/e2e/ui.test.js`

| Mã | Loại | Kịch bản kiểm thử → kết quả mong đợi |
|---|---|---|
| E2E-01 | Ngoại lệ | Đăng nhập sai mật khẩu hiển thị thông báo lỗi |
| E2E-02 | Hợp lệ | Đăng nhập PM → hiển thị 10 chức năng trên thanh điều hướng theo prototype |
| E2E-03 | Hợp lệ | Tạo hồ sơ thầu mới, thêm hạng mục và gửi phê duyệt |
| E2E-04 | Hợp lệ | Người duyệt đăng nhập và duyệt hồ sơ thầu |
| E2E-05 | Hợp lệ | Màn hình Mã dự án: danh sách có DATM-000003, chọn dự án và tạo dự án phụ qua hộp thoại |
| E2E-06 | Hợp lệ | WBS: hiển thị cây task, thêm task mới với predecessor và tự tính effort |
| E2E-07 | Hợp lệ | Phân bổ nguồn lực: thanh năng lực nhân sự và phân bổ soft book qua hộp thoại |
| E2E-08 | Ngoại lệ | Tiến độ & chất lượng: cập nhật 50% và ghi nhận lỗi chất lượng |
| E2E-09 | Hợp lệ | Chi phí vật tư: thêm forecast vật tư cho dự án DATM-000003 |
| E2E-10 | Hợp lệ | Doanh thu: hiển thị mốc TT lần 1 (Đã xuất), TT lần 2 (Chờ) |
| E2E-11 | Hợp lệ | Duyệt ngân sách: hiện thông báo "Latest action taken" và trạng thái Approved |
| E2E-12 | Hợp lệ | Điều chỉnh ngân sách DATM-000007: tổng trước 13.2M, điều chỉnh 23.2M, mới 36.4M → Submit |
| E2E-13 | Hợp lệ | Báo cáo lãnh đạo: 6 thẻ báo cáo, KPI tiến độ và bảng hiệu quả dự án |
| E2E-14 | Hợp lệ | Nhân viên công trường đăng nhập không thấy nút tạo/duyệt ngân sách nhưng xem được báo cáo |
| E2E-15 | Ngoại lệ | Không phát sinh lỗi JavaScript trên trang trong toàn bộ kịch bản |
