# Lỗi phát hiện trong quá trình kiểm thử

Các lỗi dưới đây được phát hiện khi chạy dữ liệu seed và bộ kiểm thử tự động, đã sửa trong cùng nhánh phát triển và được kiểm thử lại (các test case tương ứng hiện đều đạt).

| Mã lỗi | Mức độ | Phát hiện bởi | Mô tả | Nguyên nhân | Cách khắc phục | Trạng thái |
|---|---|---|---|---|---|---|
| DEF-01 | Cao | Seed demo (duyệt ngân sách) | Duyệt ngân sách trả lỗi 500 | Tham số `$2` dùng đồng thời làm giá trị cột `varchar` và so sánh với chuỗi → PostgreSQL báo "inconsistent types deduced for parameter" | Ép kiểu tường minh `$2::varchar` trong câu lệnh UPDATE của duyệt ngân sách và điều chỉnh ngân sách | Đã sửa, đã kiểm thử lại (IT-BUD-04) |
| DEF-02 | Cao | IT-PRJ-08…13 | Tạo dự án mới bị lỗi 409 "Dữ liệu bị trùng" sau khi người dùng đã nhập tay mã DATM-000007 | Dãy số tự sinh không bỏ qua các mã đã được nhập tay | `nextNumber()` hỗ trợ kiểm tra trùng và tự nhảy sang số kế tiếp | Đã sửa, đã kiểm thử lại (IT-PRJ-01, IT-PRJ-04) |
| DEF-03 | Thấp | IT-QT-01 | Tổng giá trị hồ sơ thầu có thuế bị sai số dấu phẩy động (53,900,000.00000001) | Cộng số thực JavaScript không làm tròn | Làm tròn 2 chữ số thập phân khi tính tổng có thuế | Đã sửa, đã kiểm thử lại (IT-QT-01) |
| DEF-04 | Trung bình | IT-REVS-10 | Dự án cấu hình "hệ thống tự duyệt": submit điều chỉnh ngân sách trả lỗi 422 | Bước tự duyệt đọc lại trạng thái `created` từ CSDL vì chưa lưu trạng thái `submitted` | Lưu trạng thái `submitted` trước khi gọi bước tự duyệt | Đã sửa, đã kiểm thử lại (IT-REVS-10) |
| DEF-05 | Thấp | E2E-15 | Lỗi JavaScript "Cannot set properties of null" khi đổi hash URL ở màn hình đăng nhập | `renderScreen()` chạy khi chưa có khung ứng dụng | Bỏ qua vẽ màn hình khi chưa đăng nhập | Đã sửa, đã kiểm thử lại (E2E-15) |
