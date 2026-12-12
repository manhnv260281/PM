-- =====================================================================
-- Dữ liệu danh mục (master data) dùng chung cho môi trường dev / test
-- =====================================================================

INSERT INTO number_sequence(code, prefix, digits, next_value, description) VALUES
  ('quotation',       'BG-',    6, 12, 'Hồ sơ thầu'),
  ('opportunity',     'CH-',    6, 1,  'Cơ hội bán hàng'),
  ('contract',        'MHD-',   8, 1,  'Hợp đồng dự án'),
  ('project_tm',      'DATM-',  6, 2,  'Dự án thương mại'),
  ('project_nb',      'DAĐT-',  6, 1,  'Dự án đầu tư nội bộ'),
  ('activity',        'TLC-',   6, 20, 'Mã hoạt động (task)'),
  ('transaction',     'GD-',    8, 30, 'Giao dịch dự báo'),
  ('actual',          'TT-',    8, 1,  'Giao dịch thực tế'),
  ('budget',          'NS-',    6, 1,  'Ngân sách dự án'),
  ('budget_revision', 'NSĐC-',  5, 1,  'Điều chỉnh ngân sách');

INSERT INTO legal_entity(code, name) VALUES
  ('tlc', 'Công ty CP Phát triển Tùng Lâm'),
  ('tl2', 'Công ty TNHH Xây lắp Tùng Lâm 2');

INSERT INTO department(code, name, parent) VALUES
  ('BP01',   'Ban Giám đốc', NULL),
  ('BP02',   'Phòng Tài chính - Kế toán', NULL),
  ('BP03',   'Ban quản lý dự án xây dựng', NULL),
  ('BP03.1', 'Ban dự án', 'BP03'),
  ('BP03.2', 'Đội thi công số 1', 'BP03'),
  ('BP03.3', 'Đội thi công số 2', 'BP03'),
  ('BP04',   'Phòng Vật tư - Thiết bị', NULL);

INSERT INTO cost_category(code, name, transaction_type) VALUES
  ('CP001', 'Chi phí nhân công trực tiếp', 'hour'),
  ('CP002', 'Chi phí giám sát, chỉ huy công trường', 'hour'),
  ('CP055', 'Thuê nhân công ngoài', 'hour'),
  ('CP006', 'Chi phí nguyên vật liệu chính', 'item'),
  ('CP007', 'Vật tư phụ, vật liệu luân chuyển', 'item'),
  ('CP019', 'Chi phí máy thi công', 'expense'),
  ('CP030', 'Chi phí vận chuyển', 'expense'),
  ('CP040', 'Chi phí chung', 'expense'),
  ('CP041', 'Chi phí lán trại, điện nước tạm', 'expense'),
  ('DT001', 'Doanh thu xây lắp', 'fee');

INSERT INTO unit(code, name) VALUES
  ('DV',  'Đơn vị'),
  ('H',   'Giờ công'),
  ('T',   'Tấn'),
  ('M3',  'Mét khối'),
  ('M2',  'Mét vuông'),
  ('BAO', 'Bao'),
  ('VIEN','Viên'),
  ('CA',  'Ca máy'),
  ('GOI', 'Gói');

INSERT INTO item(item_number, name, unit, cost_price, sales_price, category) VALUES
  ('MCT00001', 'Thép xây dựng CB400 D10-D32', 'T', 15500000, 17000000, 'CP006'),
  ('MCT00002', 'Gói vật tư hoàn thiện công trình', 'DV', 100000000, 500000000, 'CP006'),
  ('MCT00003', 'Xi măng PCB40 (bao 50kg)', 'BAO', 85000, 95000, 'CP006'),
  ('MCT00004', 'Bê tông thương phẩm M300', 'M3', 1250000, 1400000, 'CP006'),
  ('MCT00005', 'Cát vàng bê tông', 'M3', 450000, 520000, 'CP006'),
  ('MCT00006', 'Gạch đặc A1 6.5x10.5x22', 'VIEN', 1500, 1800, 'CP006'),
  ('MCT00007', 'Ván khuôn phủ phim 18mm', 'M2', 210000, 250000, 'CP007'),
  ('MCT00008', 'Dây thép buộc 1mm', 'T', 21000000, 23000000, 'CP007');

INSERT INTO sales_tax_group(code, name, rate) VALUES
  ('OUT10%', 'Thuế GTGT đầu ra 10%', 10),
  ('VAT8%',  'Thuế GTGT 8% (giảm thuế)', 8),
  ('VAT5%',  'Thuế GTGT 5%', 5),
  ('VAT0%',  'Không chịu thuế', 0);

INSERT INTO financial_dimension_value(dimension, code, name) VALUES
  ('BusinessUnit', 'TL1',    'Cty CP PT Tùng Lâm'),
  ('BusinessUnit', 'TL2',    'Cty TNHH Xây lắp Tùng Lâm 2'),
  ('CostCenter',   'CC001',  'Khối sản xuất'),
  ('CostCenter',   'CC999',  '[Để trống]'),
  ('Department',   'BP03',   'Ban quản lý dự án xây dựng'),
  ('Department',   'BP04',   'Phòng Vật tư - Thiết bị'),
  ('Division',     'BP03.1', 'Ban dự án'),
  ('Division',     'BP03.2', 'Đội thi công số 1'),
  ('Location',     'LC.01',  'Hà Nội'),
  ('Location',     'LC.02',  'Hải Phòng'),
  ('Location',     'LC.99',  '[Để trống]');

INSERT INTO forecast_model(code, name) VALUES
  ('01', 'Dự báo chính (kế hoạch)'),
  ('02', 'Ngân sách còn lại'),
  ('03', 'Ngân sách gốc');

INSERT INTO customer(account, name, account_type, tax_code, address, contact, phone) VALUES
  ('KH-000000001', 'Công ty CP Đầu tư Du lịch Hà Nội', 'customer', '0101234567',
   'Công ty cổ phần đầu tư du lịch Hà Nội, P. Hàng Bồ - Q. Hoàn Kiếm - TP Hà Nội, VNM', 'Ông Nguyễn Văn Hải', '0243 825 1234'),
  ('KH-000000002', 'Ban QLDA Đầu tư xây dựng công trình giao thông Hải Phòng', 'customer', '0200345678',
   'Số 1 Lê Hồng Phong, Ngô Quyền, Hải Phòng', 'Bà Trần Thị Mai', '0225 383 0000'),
  ('KH-000000003', 'Công ty TNHH Bất động sản Ánh Dương', 'prospect', '0109876543',
   'Tòa nhà Ánh Dương, Cầu Giấy, Hà Nội', 'Ông Lê Minh Quân', '0912 000 111'),
  ('KH-000000004', 'Trường THPT Chu Văn An', 'customer', NULL,
   '10 Thụy Khuê, Tây Hồ, Hà Nội', 'Thầy Phạm Đức', '0243 823 3333');

INSERT INTO worker(code, full_name, legal_entity, department, title, hourly_cost, hours_per_day) VALUES
  ('NV001', 'Bùi Anh Tuấn',     'tlc', 'BP03.1', 'Chỉ huy trưởng công trình', 150000, 8),
  ('NV002', 'Nghiêm Xuân Bắc',  'tlc', 'BP03.1', 'Kỹ sư giám sát',            120000, 8),
  ('NV003', 'Bùi Văn Trung',    'tlc', 'BP03.2', 'Kỹ sư thi công',             110000, 8),
  ('NV004', 'Mạc Hồng Linh',    'tlc', 'BP03.2', 'Kỹ sư QA/QC',                115000, 8),
  ('NV005', 'Đỗ Hoàng Quân',    'tlc', 'BP03',   'Giám đốc dự án',             200000, 8),
  ('NV006', 'Nguyễn Thị Kim Thắm','tlc','BP03',  'Kỹ sư dự toán',              100000, 8),
  ('NV007', 'Trần Văn Hùng',    'tlc', 'BP03.3', 'Tổ trưởng nề',                75000, 8),
  ('NV008', 'Lê Đức Thịnh',     'tl2', 'BP03.3', 'Thợ điện',                    70000, 8);
