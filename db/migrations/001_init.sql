-- =====================================================================
-- 001_init.sql — Lược đồ CSDL phần mềm Quản lý dự án xây dựng / xây lắp
-- PostgreSQL >= 13
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Hệ thống: người dùng, phiên đăng nhập, đánh số chứng từ, nhật ký
-- ---------------------------------------------------------------------
CREATE TABLE app_user (
  id            SERIAL PRIMARY KEY,
  username      VARCHAR(50)  NOT NULL UNIQUE,
  full_name     VARCHAR(200) NOT NULL,
  email         VARCHAR(200),
  password_hash TEXT         NOT NULL,
  -- admin: quản trị; pm: quản lý dự án; approver: người duyệt; staff: nhân viên
  role          VARCHAR(20)  NOT NULL DEFAULT 'staff'
                CHECK (role IN ('admin','pm','approver','staff')),
  is_active     BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE user_session (
  token      CHAR(64)    PRIMARY KEY,
  user_id    INT         NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);

-- Dãy số chứng từ (number sequence): BG-000012, DATM-000002, NS-000002 ...
CREATE TABLE number_sequence (
  code        VARCHAR(30) PRIMARY KEY,
  prefix      VARCHAR(20) NOT NULL,
  digits      INT         NOT NULL DEFAULT 6 CHECK (digits BETWEEN 1 AND 12),
  next_value  BIGINT      NOT NULL DEFAULT 1 CHECK (next_value > 0),
  description VARCHAR(200)
);

-- Lịch sử workflow / thao tác (Latest action taken ... User ...)
CREATE TABLE workflow_history (
  id          BIGSERIAL PRIMARY KEY,
  entity_type VARCHAR(40) NOT NULL,
  entity_id   INT         NOT NULL,
  action      VARCHAR(40) NOT NULL,
  from_status VARCHAR(30),
  to_status   VARCHAR(30),
  comment     TEXT,
  user_id     INT REFERENCES app_user(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_workflow_history_entity ON workflow_history(entity_type, entity_id, created_at DESC);

-- ---------------------------------------------------------------------
-- 2. Danh mục (master data)
-- ---------------------------------------------------------------------
CREATE TABLE legal_entity (
  code VARCHAR(10)  PRIMARY KEY,           -- tlc
  name VARCHAR(200) NOT NULL
);

CREATE TABLE department (
  code      VARCHAR(20)  PRIMARY KEY,      -- BP03, BP03.1
  name      VARCHAR(200) NOT NULL,
  parent    VARCHAR(20)  REFERENCES department(code)
);

CREATE TABLE customer (
  id            SERIAL PRIMARY KEY,
  account       VARCHAR(30)  NOT NULL UNIQUE, -- KH-000000001
  name          VARCHAR(300) NOT NULL,
  account_type  VARCHAR(20)  NOT NULL DEFAULT 'customer'
                CHECK (account_type IN ('customer','prospect')),
  tax_code      VARCHAR(20),
  address       TEXT,
  contact       VARCHAR(200),
  phone         VARCHAR(30),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE worker (
  id              SERIAL PRIMARY KEY,
  code            VARCHAR(30)  NOT NULL UNIQUE,
  full_name       VARCHAR(200) NOT NULL,
  legal_entity    VARCHAR(10)  NOT NULL REFERENCES legal_entity(code),
  department      VARCHAR(20)  REFERENCES department(code),
  title           VARCHAR(100),
  hourly_cost     NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (hourly_cost >= 0),
  hours_per_day   NUMERIC(5,2)  NOT NULL DEFAULT 8 CHECK (hours_per_day > 0 AND hours_per_day <= 24),
  is_active       BOOLEAN NOT NULL DEFAULT TRUE
);

-- Nhóm chi phí: CP001 (nhân công), CP006 (vật tư), CP040 (chi phí chung) ...
CREATE TABLE cost_category (
  code             VARCHAR(20)  PRIMARY KEY,
  name             VARCHAR(200) NOT NULL,
  transaction_type VARCHAR(20)  NOT NULL
                   CHECK (transaction_type IN ('hour','item','expense','fee'))
);

CREATE TABLE unit (
  code VARCHAR(20)  PRIMARY KEY,
  name VARCHAR(100) NOT NULL
);

CREATE TABLE item (
  id           SERIAL PRIMARY KEY,
  item_number  VARCHAR(30)  NOT NULL UNIQUE,   -- MCT00002
  name         VARCHAR(300) NOT NULL,
  unit         VARCHAR(20)  NOT NULL REFERENCES unit(code),
  cost_price   NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (cost_price >= 0),
  sales_price  NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (sales_price >= 0),
  category     VARCHAR(20)  REFERENCES cost_category(code)
);

CREATE TABLE sales_tax_group (
  code VARCHAR(20) PRIMARY KEY,   -- OUT10%
  name VARCHAR(100) NOT NULL,
  rate NUMERIC(5,2) NOT NULL CHECK (rate >= 0 AND rate <= 100)
);

-- Chiều tài chính (BusinessUnit, CostCenter, Department, Division, Location)
CREATE TABLE financial_dimension_value (
  dimension VARCHAR(30) NOT NULL
            CHECK (dimension IN ('BusinessUnit','CostCenter','Department','Division','Location')),
  code      VARCHAR(30) NOT NULL,
  name      VARCHAR(200) NOT NULL,
  PRIMARY KEY (dimension, code)
);

-- ---------------------------------------------------------------------
-- 3. Đấu thầu: hồ sơ thầu (Project quotation) & cơ hội (opportunity)
-- ---------------------------------------------------------------------
CREATE TABLE opportunity (
  id          SERIAL PRIMARY KEY,
  code        VARCHAR(30)  NOT NULL UNIQUE,
  customer_id INT          NOT NULL REFERENCES customer(id),
  name        VARCHAR(300) NOT NULL,
  est_value   NUMERIC(18,2) NOT NULL DEFAULT 0,
  status      VARCHAR(20)  NOT NULL DEFAULT 'open' CHECK (status IN ('open','won','lost')),
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE quotation (
  id                SERIAL PRIMARY KEY,
  code              VARCHAR(30)  NOT NULL UNIQUE,     -- BG-000012
  name              VARCHAR(300) NOT NULL,
  quotation_type    VARCHAR(20)  NOT NULL DEFAULT 'fixed_price'
                    CHECK (quotation_type IN ('fixed_price','time_material','investment')),
  sales_unit        VARCHAR(20)  NOT NULL DEFAULT 'TLC',
  customer_id       INT          NOT NULL REFERENCES customer(id),
  invoice_customer_id INT        REFERENCES customer(id),
  contact           VARCHAR(200),
  delivery_name     VARCHAR(300),
  delivery_address  TEXT,
  sales_tax_group   VARCHAR(20)  REFERENCES sales_tax_group(code),
  valid_until       DATE,
  -- created -> submitted -> approved -> sent -> confirmed (-> project) | rejected | lost
  status            VARCHAR(20)  NOT NULL DEFAULT 'created'
                    CHECK (status IN ('created','submitted','approved','rejected','sent','confirmed','lost')),
  opportunity_id    INT          REFERENCES opportunity(id),
  project_id        INT,          -- FK thêm sau khi có bảng project
  created_by        INT REFERENCES app_user(id),
  created_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX ix_quotation_customer ON quotation(customer_id);
CREATE INDEX ix_quotation_status   ON quotation(status);

CREATE TABLE quotation_line (
  id              SERIAL PRIMARY KEY,
  quotation_id    INT NOT NULL REFERENCES quotation(id) ON DELETE CASCADE,
  line_no         INT NOT NULL,
  description     VARCHAR(300) NOT NULL,
  category        VARCHAR(20)  NOT NULL REFERENCES cost_category(code),
  item_id         INT REFERENCES item(id),
  quantity        NUMERIC(18,3) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit            VARCHAR(20)  REFERENCES unit(code),
  cost_price      NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (cost_price >= 0),
  sales_price     NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (sales_price >= 0),
  UNIQUE (quotation_id, line_no)
);

-- ---------------------------------------------------------------------
-- 4. Hợp đồng & dự án
-- ---------------------------------------------------------------------
CREATE TABLE project_contract (
  id            SERIAL PRIMARY KEY,
  code          VARCHAR(30)  NOT NULL UNIQUE,     -- MHD-00000001
  name          VARCHAR(300) NOT NULL,
  customer_id   INT          NOT NULL REFERENCES customer(id),
  contract_value NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (contract_value >= 0),
  currency      CHAR(3)      NOT NULL DEFAULT 'VND',
  sign_date     DATE,
  start_date    DATE,
  end_date      DATE,
  retention_pct NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (retention_pct BETWEEN 0 AND 100), -- % giữ lại bảo hành
  status        VARCHAR(20)  NOT NULL DEFAULT 'draft'
                CHECK (status IN ('draft','active','closed')),
  quotation_id  INT REFERENCES quotation(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date)
);

CREATE TABLE project (
  id                SERIAL PRIMARY KEY,
  code              VARCHAR(40)  NOT NULL UNIQUE,  -- DATM-000002, DAĐT-000001-01
  name              VARCHAR(300) NOT NULL,
  project_type      VARCHAR(20)  NOT NULL
                    CHECK (project_type IN ('fixed_price','time_material','investment','internal')),
  project_group     VARCHAR(10)  NOT NULL CHECK (project_group IN ('TM','NB')),
  legal_entity      VARCHAR(10)  NOT NULL DEFAULT 'tlc' REFERENCES legal_entity(code),
  parent_id         INT          REFERENCES project(id),
  is_header         BOOLEAN      NOT NULL DEFAULT FALSE,
  subproject_format VARCHAR(10)  NOT NULL DEFAULT '-##',
  contract_id       INT          REFERENCES project_contract(id),
  customer_id       INT          REFERENCES customer(id),
  quotation_id      INT          REFERENCES quotation(id),
  manager_id        INT          REFERENCES worker(id),
  department        VARCHAR(20)  REFERENCES department(code),
  location          VARCHAR(300),
  start_date        DATE         NOT NULL,
  end_date          DATE,
  -- created -> in_process -> finished -> closed
  status            VARCHAR(20)  NOT NULL DEFAULT 'created'
                    CHECK (status IN ('created','in_process','finished','closed')),
  -- kiểm soát ngân sách: off | warn | block
  budget_control    VARCHAR(10)  NOT NULL DEFAULT 'warn'
                    CHECK (budget_control IN ('off','warn','block')),
  -- tự duyệt ngân sách khi submit
  budget_auto_approve BOOLEAN    NOT NULL DEFAULT FALSE,
  created_by        INT REFERENCES app_user(id),
  created_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CHECK (end_date IS NULL OR end_date >= start_date),
  CHECK (parent_id IS NULL OR parent_id <> id)
);
CREATE INDEX ix_project_parent ON project(parent_id);

ALTER TABLE quotation ADD CONSTRAINT fk_quotation_project
  FOREIGN KEY (project_id) REFERENCES project(id);

-- ---------------------------------------------------------------------
-- 5. WBS & task, phụ thuộc, phân bổ nguồn lực, chất lượng
-- ---------------------------------------------------------------------
CREATE TABLE wbs_task (
  id                SERIAL PRIMARY KEY,
  project_id        INT NOT NULL REFERENCES project(id) ON DELETE CASCADE,
  parent_id         INT REFERENCES wbs_task(id) ON DELETE CASCADE,
  wbs_code          VARCHAR(30)  NOT NULL,          -- 1, 2, 2.1, 2.2
  sort_order        NUMERIC(14,4) NOT NULL DEFAULT 0,
  activity_number   VARCHAR(30)  NOT NULL UNIQUE,   -- TLC-000026
  name              VARCHAR(300) NOT NULL,
  category          VARCHAR(20)  REFERENCES cost_category(code),
  start_date        DATE NOT NULL,
  finish_date       DATE NOT NULL,
  duration_days     NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (duration_days >= 0),
  effort_hours      NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (effort_hours >= 0),
  num_resources     NUMERIC(6,2)  NOT NULL DEFAULT 1 CHECK (num_resources >= 0),
  -- not_started | in_process | completed | delayed | on_hold
  status            VARCHAR(20)  NOT NULL DEFAULT 'not_started'
                    CHECK (status IN ('not_started','in_process','completed','delayed','on_hold')),
  percent_complete  NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (percent_complete BETWEEN 0 AND 100),
  actual_start      DATE,
  actual_finish     DATE,
  remaining_effort  NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (remaining_effort >= 0),
  -- nghiệm thu: pending | accepted | rejected | rework
  inspection_result VARCHAR(20)  NOT NULL DEFAULT 'pending'
                    CHECK (inspection_result IN ('pending','accepted','rejected','rework')),
  quality_note      TEXT,
  created_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT uq_wbs_code UNIQUE (project_id, wbs_code) DEFERRABLE INITIALLY DEFERRED,
  CHECK (finish_date >= start_date),
  CHECK (status <> 'completed' OR percent_complete = 100)
);
CREATE INDEX ix_wbs_task_project ON wbs_task(project_id, sort_order);

CREATE TABLE task_dependency (
  task_id         INT NOT NULL REFERENCES wbs_task(id) ON DELETE CASCADE,
  predecessor_id  INT NOT NULL REFERENCES wbs_task(id) ON DELETE CASCADE,
  dep_type        CHAR(2) NOT NULL DEFAULT 'FS' CHECK (dep_type IN ('FS','SS','FF','SF')),
  PRIMARY KEY (task_id, predecessor_id),
  CHECK (task_id <> predecessor_id)
);

CREATE TABLE resource_assignment (
  id            SERIAL PRIMARY KEY,
  task_id       INT NOT NULL REFERENCES wbs_task(id) ON DELETE CASCADE,
  worker_id     INT NOT NULL REFERENCES worker(id),
  booking_type  VARCHAR(10) NOT NULL CHECK (booking_type IN ('soft','hard')),
  start_date    DATE NOT NULL,
  end_date      DATE NOT NULL,
  hours         NUMERIC(10,2) NOT NULL CHECK (hours > 0),
  status        VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','cancelled')),
  created_by    INT REFERENCES app_user(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date)
);
CREATE INDEX ix_assignment_worker ON resource_assignment(worker_id, start_date, end_date) WHERE status = 'active';
CREATE INDEX ix_assignment_task   ON resource_assignment(task_id);

-- Nhật ký cập nhật tiến độ
CREATE TABLE progress_update (
  id               BIGSERIAL PRIMARY KEY,
  task_id          INT NOT NULL REFERENCES wbs_task(id) ON DELETE CASCADE,
  update_date      DATE NOT NULL DEFAULT CURRENT_DATE,
  status           VARCHAR(20) NOT NULL,
  percent_complete NUMERIC(5,2) NOT NULL,
  remaining_effort NUMERIC(12,2),
  note             TEXT,
  user_id          INT REFERENCES app_user(id),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Lỗi chất lượng / sai sót cần khắc phục
CREATE TABLE quality_issue (
  id           SERIAL PRIMARY KEY,
  task_id      INT NOT NULL REFERENCES wbs_task(id) ON DELETE CASCADE,
  title        VARCHAR(300) NOT NULL,
  severity     VARCHAR(10)  NOT NULL DEFAULT 'medium' CHECK (severity IN ('low','medium','high','critical')),
  status       VARCHAR(10)  NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
  due_date     DATE,
  resolved_at  TIMESTAMPTZ,
  created_by   INT REFERENCES app_user(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_quality_issue_task ON quality_issue(task_id, status);

-- ---------------------------------------------------------------------
-- 6. Dự báo (forecast): lương (hour), vật tư (item), chi phí chung (expense),
--    doanh thu theo mốc thanh toán (on_account)
-- ---------------------------------------------------------------------
CREATE TABLE forecast_model (
  code VARCHAR(10) PRIMARY KEY,
  name VARCHAR(100) NOT NULL
);

CREATE TABLE project_forecast (
  id               SERIAL PRIMARY KEY,
  transaction_code VARCHAR(30) NOT NULL UNIQUE,   -- GD-00000033
  forecast_model   VARCHAR(10) NOT NULL REFERENCES forecast_model(code),
  project_id       INT NOT NULL REFERENCES project(id) ON DELETE CASCADE,
  task_id          INT REFERENCES wbs_task(id) ON DELETE SET NULL,
  transaction_type VARCHAR(20) NOT NULL CHECK (transaction_type IN ('hour','item','expense','on_account')),
  project_date     DATE NOT NULL,
  category         VARCHAR(20) REFERENCES cost_category(code),
  item_id          INT REFERENCES item(id),
  worker_id        INT REFERENCES worker(id),
  description      VARCHAR(300),
  funding_source   VARCHAR(100),
  line_property    VARCHAR(10) NOT NULL DEFAULT '01',
  quantity         NUMERIC(18,3) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit             VARCHAR(20) REFERENCES unit(code),
  cost_price       NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (cost_price >= 0),
  sales_price      NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (sales_price >= 0),
  currency         CHAR(3) NOT NULL DEFAULT 'VND',
  -- chiều tài chính
  dim_business_unit VARCHAR(30),
  dim_cost_center   VARCHAR(30),
  dim_department    VARCHAR(30),
  dim_division      VARCHAR(30),
  dim_location      VARCHAR(30),
  -- doanh thu: trạng thái hóa đơn mốc thanh toán
  invoice_status   VARCHAR(20) NOT NULL DEFAULT 'none'
                   CHECK (invoice_status IN ('none','pending','invoiced','paid')),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (transaction_type = 'on_account' OR category IS NOT NULL),
  CHECK (transaction_type <> 'item' OR item_id IS NOT NULL)
);
CREATE INDEX ix_forecast_project ON project_forecast(project_id, transaction_type);

-- ---------------------------------------------------------------------
-- 7. Ngân sách, duyệt ngân sách, điều chỉnh ngân sách
-- ---------------------------------------------------------------------
CREATE TABLE project_budget (
  id               SERIAL PRIMARY KEY,
  code             VARCHAR(30) NOT NULL UNIQUE,       -- NS-000002
  project_id       INT NOT NULL UNIQUE REFERENCES project(id) ON DELETE CASCADE,
  description      VARCHAR(300),
  original_model   VARCHAR(10) REFERENCES forecast_model(code),
  remaining_model  VARCHAR(10) REFERENCES forecast_model(code),
  -- draft -> submitted -> approved | rejected
  status           VARCHAR(20) NOT NULL DEFAULT 'draft'
                   CHECK (status IN ('draft','submitted','approved','rejected')),
  approved_by      INT REFERENCES app_user(id),
  approved_at      TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE budget_line (
  id               SERIAL PRIMARY KEY,
  budget_id        INT NOT NULL REFERENCES project_budget(id) ON DELETE CASCADE,
  task_id          INT REFERENCES wbs_task(id) ON DELETE SET NULL,
  transaction_type VARCHAR(20) NOT NULL CHECK (transaction_type IN ('hour','item','expense','revenue')),
  category         VARCHAR(20) REFERENCES cost_category(code),
  original_amount  NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (original_amount >= 0),
  approved_revisions   NUMERIC(18,2) NOT NULL DEFAULT 0,
  unapproved_revisions NUMERIC(18,2) NOT NULL DEFAULT 0,
  CHECK (original_amount + approved_revisions >= 0)
);
CREATE UNIQUE INDEX ux_budget_line_key
  ON budget_line(budget_id, transaction_type, COALESCE(category,''), COALESCE(task_id,0));

CREATE TABLE budget_revision (
  id             SERIAL PRIMARY KEY,
  code           VARCHAR(30) NOT NULL UNIQUE,         -- NSĐC-00004
  budget_id      INT NOT NULL REFERENCES project_budget(id) ON DELETE CASCADE,
  revision_date  DATE NOT NULL DEFAULT CURRENT_DATE,
  requested_date DATE NOT NULL DEFAULT CURRENT_DATE,
  description    VARCHAR(300),
  requester_type VARCHAR(20) NOT NULL DEFAULT 'internal' CHECK (requester_type IN ('customer','internal')),
  requested_by   VARCHAR(100),
  comment        TEXT,
  -- created -> submitted -> approved | rejected
  status         VARCHAR(20) NOT NULL DEFAULT 'created'
                 CHECK (status IN ('created','submitted','approved','rejected')),
  approved_by    INT REFERENCES app_user(id),
  approved_at    TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE budget_revision_line (
  id               SERIAL PRIMARY KEY,
  revision_id      INT NOT NULL REFERENCES budget_revision(id) ON DELETE CASCADE,
  budget_line_id   INT REFERENCES budget_line(id),
  task_id          INT REFERENCES wbs_task(id) ON DELETE SET NULL,
  transaction_type VARCHAR(20) NOT NULL CHECK (transaction_type IN ('hour','item','expense','revenue')),
  category         VARCHAR(20) REFERENCES cost_category(code),
  previous_amount  NUMERIC(18,2) NOT NULL DEFAULT 0,
  revision_amount  NUMERIC(18,2) NOT NULL CHECK (revision_amount <> 0)
);

-- ---------------------------------------------------------------------
-- 8. Giao dịch thực tế (actual cost / revenue) & hóa đơn
-- ---------------------------------------------------------------------
CREATE TABLE project_transaction (
  id               SERIAL PRIMARY KEY,
  code             VARCHAR(30) NOT NULL UNIQUE,
  project_id       INT NOT NULL REFERENCES project(id) ON DELETE CASCADE,
  task_id          INT REFERENCES wbs_task(id) ON DELETE SET NULL,
  transaction_type VARCHAR(20) NOT NULL CHECK (transaction_type IN ('hour','item','expense','revenue')),
  category         VARCHAR(20) REFERENCES cost_category(code),
  trans_date       DATE NOT NULL,
  description      VARCHAR(300),
  quantity         NUMERIC(18,3) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  amount           NUMERIC(18,2) NOT NULL CHECK (amount >= 0),
  worker_id        INT REFERENCES worker(id),
  item_id          INT REFERENCES item(id),
  over_budget      BOOLEAN NOT NULL DEFAULT FALSE,
  created_by       INT REFERENCES app_user(id),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_transaction_project ON project_transaction(project_id, transaction_type, trans_date);

-- ---------------------------------------------------------------------
-- 9. View tổng hợp
-- ---------------------------------------------------------------------
CREATE VIEW v_budget_line AS
SELECT bl.*,
       bl.original_amount + bl.approved_revisions                         AS total_budget,
       COALESCE((SELECT SUM(t.amount) FROM project_transaction t
                  JOIN project_budget b ON b.id = bl.budget_id
                 WHERE t.project_id = b.project_id
                   AND t.transaction_type = bl.transaction_type
                   AND COALESCE(t.category,'') = COALESCE(bl.category,'')
                   AND (bl.task_id IS NULL OR t.task_id = bl.task_id)), 0) AS actual_amount
  FROM budget_line bl;
