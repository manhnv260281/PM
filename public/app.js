// =====================================================================
// ERP PM - Giao diện quản lý dự án xây lắp (vanilla JS, không cần build)
// Bố cục & phong cách theo prototype "ERP Project Management - Input Prototype"
// =====================================================================

const state = {
  token: localStorage.getItem('pm_token'),
  user: JSON.parse(localStorage.getItem('pm_user') || 'null'),
  projectId: Number(localStorage.getItem('pm_project')) || null,
  screen: location.hash.slice(1) || 'quotation',
  master: {},
  sel: {},
};

// ---------------------------------------------------------------- utils
const h = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtMoney = (n) => (n == null || n === '' ? '' : Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const fmtNum = (n) => (n == null || n === '' ? '' : Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 }));
const fmtShort = (n) => {
  const v = Number(n || 0);
  if (Math.abs(v) >= 1e9) return (v / 1e9).toFixed(1) + 'B';
  if (Math.abs(v) >= 1e6) return (v / 1e6).toFixed(1) + 'M';
  if (Math.abs(v) >= 1e3) return (v / 1e3).toFixed(0) + 'K';
  return String(v);
};
const fmtDate = (d) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '');
const fmtDateTime = (d) => (d ? new Date(d).toLocaleString('vi-VN') : '');
const icon = (name) => `<svg aria-hidden="true"><use href="#i-${name}"></use></svg>`;
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const LABELS = {
  status: {
    created: 'Created', submitted: 'Chờ duyệt', approved: 'Approved', rejected: 'Rejected', sent: 'Đã gửi KH',
    confirmed: 'Confirmed', lost: 'Thua thầu', draft: 'Draft', in_process: 'In process', finished: 'Finished',
    closed: 'Closed', not_started: 'Not started', completed: 'Completed', delayed: 'Delayed', on_hold: 'On hold',
    active: 'Active', cancelled: 'Cancelled', open: 'Open', resolved: 'Resolved',
    pending: 'Chờ', invoiced: 'Đã xuất', paid: 'Đã thu', none: '',
    accepted: 'Accepted', rework: 'Rework', available: 'Available', partial: 'Partial', booked: 'Booked',
  },
  ptype: { fixed_price: 'Fixed-price', time_material: 'Time and material', investment: 'Investment', internal: 'Internal' },
  ttype: { hour: 'Hour', item: 'Item', expense: 'Expense', revenue: 'Revenue', on_account: 'On-account', fee: 'Fee' },
  role: { admin: 'Quản trị', pm: 'Quản lý dự án', approver: 'Người duyệt', staff: 'Nhân viên' },
};
const statusColor = (s) => ({
  approved: 'green', confirmed: 'green', completed: 'green', accepted: 'green', paid: 'green', resolved: 'green', available: 'green', finished: 'green',
  submitted: 'amber', created: 'amber', draft: 'amber', pending: 'amber', delayed: 'red', rework: 'red', rejected: 'red', lost: 'red',
  open: 'red', booked: 'red', partial: 'amber', closed: 'blue', invoiced: 'blue', sent: 'blue', in_process: 'blue',
}[s] || 'blue');
const pill = (s, text) => `<span class="status ${statusColor(s)}">${h(text ?? LABELS.status[s] ?? s)}</span>`;

function toast(msg, type = 'ok') {
  const el = document.createElement('div');
  el.className = `toast ${type === 'ok' ? '' : type}`;
  el.textContent = msg;
  $('#toast').append(el);
  setTimeout(() => el.remove(), type === 'error' ? 6000 : 3500);
}

async function api(method, url, body) {
  const res = await fetch('/api' + url, {
    method,
    headers: { 'content-type': 'application/json', ...(state.token ? { authorization: `Bearer ${state.token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 401 && url !== '/auth/login') { logout(); throw new Error('Phiên đăng nhập đã hết hạn'); }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error?.message || `Lỗi ${res.status}`);
  if (data?.warnings?.length) data.warnings.forEach((w) => toast(w, 'warn'));
  return data;
}

/** Bọc thao tác: hiển thị lỗi / thông báo thành công, rồi vẽ lại màn hình. */
async function run(fn, okMsg) {
  try {
    const r = await fn();
    if (okMsg) toast(okMsg);
    await renderScreen();
    return r;
  } catch (e) {
    toast(e.message, 'error');
    return undefined;
  }
}

/** Đọc dữ liệu form theo thuộc tính name, bỏ qua giá trị rỗng. */
function formData(root) {
  const out = {};
  for (const el of $$('[name]', root)) {
    if (el.type === 'checkbox') { out[el.name] = el.checked; continue; }
    const v = el.value.trim();
    if (v === '') continue;
    out[el.name] = el.dataset.type === 'number' ? Number(v.replace(/,/g, '')) : (el.dataset.type === 'int' ? Number(v) : v);
  }
  return out;
}

// ------------------------------------------------------------ form helpers
function opts(list, value, { valueKey = 'value', labelKey = 'label', empty } = {}) {
  const items = list.map((o) => (typeof o === 'object' ? o : { [valueKey]: o, [labelKey]: o }));
  return (empty !== undefined ? `<option value="">${h(empty)}</option>` : '') +
    items.map((o) => `<option value="${h(o[valueKey])}" ${String(o[valueKey]) === String(value ?? '') ? 'selected' : ''}>${h(o[labelKey])}</option>`).join('');
}
function field(label, name, value, { type = 'text', wide = false, readonly = false, options = null, num = false, placeholder = '', attrs = '' } = {}) {
  let input;
  if (options !== null) input = `<select name="${name}" ${readonly ? 'disabled' : ''} ${attrs}>${options}</select>`;
  else if (type === 'textarea') input = `<textarea name="${name}" ${readonly ? 'readonly class="readonly"' : ''} placeholder="${h(placeholder)}" ${attrs}>${h(value)}</textarea>`;
  else {
    const v = num && value !== '' && value != null ? fmtMoney(value) : value;
    input = `<input name="${name}" type="${type}" value="${h(v)}" ${num ? 'data-type="number"' : ''} ${readonly ? 'readonly class="readonly"' : ''} placeholder="${h(placeholder)}" ${attrs}>`;
  }
  return `<div class="field ${wide ? 'wide' : ''}"><label>${h(label)}</label>${input}</div>`;
}
const ro = (label, value, wide = false) => `<div class="field ${wide ? 'wide' : ''}"><label>${h(label)}</label><input class="readonly" readonly value="${h(value)}"></div>`;
const infoRow = (k, v) => `<div class="info-row"><span>${h(k)}</span><strong>${v}</strong></div>`;
const ribbon = (groups) => `<div class="ribbon">${groups.map((g) =>
  `<button type="button" class="ribbon-group" data-act="${g.act}" ${g.disabled ? 'disabled' : ''}><span class="ribbon-action ${g.tone || ''}">${icon(g.icon || 'grid')}</span><span>${h(g.label)}</span></button>`).join('')}</div>`;
const btn = (label, act, { cls = '', ico = '', disabled = false, data = '' } = {}) =>
  `<button type="button" class="btn ${cls}" data-act="${act}" ${data} ${disabled ? 'disabled' : ''}>${ico ? icon(ico) : ''}${h(label)}</button>`;
const table = (heads, rows, empty = 'Chưa có dữ liệu') => `<div class="table-wrap"><table><thead><tr>${heads.map((x) =>
  typeof x === 'string' ? `<th>${h(x)}</th>` : `<th style="${x.style || ''}" class="${x.cls || ''}">${h(x.t)}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.join('') : `<tr><td colspan="${heads.length}" class="empty">${h(empty)}</td></tr>`}</tbody></table></div>`;
const historyBlock = (list) => (list?.length ? `<div class="history"><strong>Lịch sử xử lý</strong>${list.slice(0, 8).map((x) =>
  `<div>${fmtDateTime(x.created_at)} · ${h(x.username || 'Hệ thống')} · ${h(x.action)}${x.to_status ? ' → ' + h(LABELS.status[x.to_status] || x.to_status) : ''}${x.comment ? ' · ' + h(x.comment) : ''}</div>`).join('')}</div>` : '');

function bind(root, handlers) {
  for (const el of $$('[data-act]', root)) {
    const fn = handlers[el.dataset.act];
    if (!fn) continue;
    const ev = el.tagName === 'SELECT' || el.dataset.ev === 'change' ? 'change' : 'click';
    el.addEventListener(ev, (e) => { e.stopPropagation(); fn(el, e); });
  }
}

// ------------------------------------------------------------------ modal
function openModal(title, body, actions = []) {
  $('#modalTitle').textContent = title;
  $('#modalBody').innerHTML = body;
  $('#modalActions').innerHTML = actions.map((a, i) => `<button type="button" class="btn ${a.cls || ''}" data-i="${i}">${a.icon ? icon(a.icon) : ''}${h(a.label)}</button>`).join('') +
    '<button type="button" class="btn" data-i="cancel">Cancel</button>';
  $$('#modalActions button').forEach((b) => b.addEventListener('click', async () => {
    if (b.dataset.i === 'cancel') return closeModal();
    const a = actions[Number(b.dataset.i)];
    const keep = await a.onClick($('#modalBody'));
    if (keep !== false) closeModal();
  }));
  $('#modalBackdrop').classList.add('open');
}
function closeModal() { $('#modalBackdrop').classList.remove('open'); }
$('#closeModal').addEventListener('click', closeModal);
$('#modalBackdrop').addEventListener('click', (e) => { if (e.target.id === 'modalBackdrop') closeModal(); });

/** Chạy thao tác trong modal: lỗi thì giữ modal mở. */
async function modalRun(fn, okMsg) {
  try { await fn(); if (okMsg) toast(okMsg); await renderScreen(); return true; } catch (e) { toast(e.message, 'error'); return false; }
}

// -------------------------------------------------------------- master data
async function loadMaster() {
  const types = ['customers', 'workers', 'categories', 'units', 'items', 'tax-groups', 'departments', 'legal-entities', 'dimensions', 'forecast-models'];
  const res = await Promise.all(types.map((t) => api('GET', `/master/${t}`)));
  types.forEach((t, i) => { state.master[t] = res[i]; });
}
async function loadProjects() { state.projects = await api('GET', '/projects'); }
const M = (t) => state.master[t] || [];
const can = (...roles) => state.user && (state.user.role === 'admin' || roles.includes(state.user.role));
const customerOpts = (v, empty = '') => opts(M('customers').map((c) => ({ value: c.id, label: `${c.account} - ${c.name}` })), v, { empty });
const categoryOpts = (v, type, empty) => opts(M('categories').filter((c) => !type || c.transaction_type === type).map((c) => ({ value: c.code, label: `${c.code} - ${c.name}` })), v, { empty });
const unitOpts = (v) => opts(M('units').map((u) => ({ value: u.code, label: u.name })), v, { empty: '' });
const workerOpts = (v, empty = '') => opts(M('workers').map((w) => ({ value: w.id, label: `${w.full_name} (${w.code})` })), v, { empty });
const deptOpts = (v, empty = '') => opts(M('departments').map((d) => ({ value: d.code, label: `${d.code} - ${d.name}` })), v, { empty });
const dimOpts = (dim, v) => opts(M('dimensions').filter((d) => d.dimension === dim).map((d) => ({ value: d.code, label: `${d.code} - ${d.name}` })), v, { empty: '' });
const currentProject = () => state.projects?.find((p) => p.id === state.projectId);

// ================================================================ SCREENS
const SCREENS = {
  quotation: { step: 1, nav: 'Hồ sơ thầu', title: 'Tạo hồ sơ thầu', sub: 'Màn hình nhập liệu Project quotation theo quy trình đấu thầu.', render: renderQuotation },
  project: { step: 2, nav: 'Mã dự án', title: 'Tạo mới mã dự án', sub: 'Tạo project, project contract và dự án phụ theo hierarchy.', render: renderProject },
  wbs: { step: 3, nav: 'WBS & task', title: 'Tạo WBS dự án', sub: 'Chia hạng mục công việc, task, effort, duration và category.', render: renderWbs, needProject: true },
  resource: { step: 4, nav: 'Phân bổ nguồn lực', title: 'Phân bổ nguồn lực dự án', sub: 'Gán nhân sự vào task và kiểm tra năng lực theo tuần.', render: renderResource, needProject: true },
  progress: { step: 5, nav: 'Tiến độ & chất lượng', title: 'Cập nhật tiến độ thi công & chất lượng', sub: 'Cập nhật trạng thái task, % hoàn thành và kết quả nghiệm thu.', render: renderProgress, needProject: true },
  cost: { step: 6, nav: 'Chi phí vật tư', title: 'Lập kế hoạch chi phí (lương, vật tư, chi phí chung)', sub: 'Cập nhật chi phí theo từng task trong dự án và ghi nhận chi phí thực tế.', render: renderCost, needProject: true },
  revenue: { step: 7, nav: 'Doanh thu', title: 'Lập kế hoạch doanh thu cho dự án', sub: 'Cập nhật doanh thu dự kiến theo các mốc thanh toán.', render: renderRevenue, needProject: true },
  budget: { step: 8, nav: 'Duyệt ngân sách', title: 'Duyệt ngân sách dự án', sub: 'Lập ngân sách từ dự báo, trình duyệt và khóa trạng thái Approved.', render: renderBudget, needProject: true },
  revision: { step: 9, nav: 'Điều chỉnh ngân sách', title: 'Điều chỉnh ngân sách dự án', sub: 'Tạo revision, nhập giá trị điều chỉnh và submit workflow.', render: renderRevision, needProject: true },
  reports: { step: 10, nav: 'Báo cáo', title: 'Hệ thống báo cáo phục vụ lãnh đạo', sub: 'Dashboard tổng hợp tiến độ, chi phí, doanh thu và cảnh báo.', render: renderReports },
};

function renderLogin() {
  $('#root').innerHTML = `<div class="login-wrap"><form class="login-card" id="loginForm">
    <div class="brand" style="border:0;padding:0 0 10px"><div class="app-mark">PM</div><div><strong style="color:var(--ink)">ERP PM</strong><small>Quản lý dự án xây lắp</small></div></div>
    <h1>Đăng nhập</h1>
    <div class="field"><label>Tên đăng nhập</label><input name="username" autocomplete="username" required></div>
    <div class="field"><label>Mật khẩu</label><input name="password" type="password" autocomplete="current-password" required></div>
    <button class="btn primary" type="submit">Đăng nhập</button>
    <div class="login-hint">Tài khoản demo: <b>thamntk</b> / Pm@123 (quản lý dự án) · <b>quandh3</b> / Approver@123 (người duyệt) · <b>tuanba</b> / Staff@123 (công trường) · <b>admin</b> / Admin@123</div>
  </form></div>`;
  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const r = await api('POST', '/auth/login', formData(e.target));
      state.token = r.token; state.user = r.user;
      localStorage.setItem('pm_token', r.token); localStorage.setItem('pm_user', JSON.stringify(r.user));
      await boot();
    } catch (err) { toast(err.message, 'error'); }
  });
}

function logout() {
  if (state.token) fetch('/api/auth/logout', { method: 'POST', headers: { authorization: `Bearer ${state.token}` } }).catch(() => {});
  state.token = null; state.user = null;
  localStorage.removeItem('pm_token'); localStorage.removeItem('pm_user');
  renderLogin();
}

function renderShell() {
  $('#root').innerHTML = `<div class="app">
    <aside>
      <div class="brand"><div class="app-mark">PM</div><div><strong>ERP PM</strong><small>Quản lý dự án xây lắp</small></div></div>
      <nav>${Object.entries(SCREENS).map(([id, s]) => `<button class="nav-btn" data-step="${s.step}" data-screen="${id}">${h(s.nav)}</button>`).join('')}</nav>
      <div class="user-box"><strong>${h(state.user.full_name)}</strong>${h(LABELS.role[state.user.role])}<br><button type="button" id="logoutBtn">Đăng xuất</button></div>
    </aside>
    <main>
      <header>
        <div><h1 id="pageTitle"></h1><div class="subtitle" id="pageSubtitle"></div></div>
        <div class="header-actions">
          <label class="project-picker">Dự án <select id="projectPicker"></select></label>
        </div>
      </header>
      <div class="workspace" id="workspace"></div>
    </main>
  </div>`;
  $$('.nav-btn').forEach((b) => b.addEventListener('click', () => { location.hash = b.dataset.screen; }));
  $('#logoutBtn').addEventListener('click', logout);
  $('#projectPicker').addEventListener('change', (e) => selectProject(Number(e.target.value) || null));
}

function renderProjectPicker() {
  const sel = $('#projectPicker');
  sel.innerHTML = opts((state.projects || []).map((p) => ({ value: p.id, label: `${p.code} - ${p.name}` })), state.projectId, { empty: '— Chọn dự án —' });
}

function selectProject(id) {
  state.projectId = id;
  state.sel = {};
  if (id) localStorage.setItem('pm_project', String(id)); else localStorage.removeItem('pm_project');
  renderScreen();
}

// Cờ "đã vẽ xong" giúp kiểm thử tự động biết khi nào màn hình ổn định
let renderSeq = 0;
async function renderScreen() {
  const mySeq = ++renderSeq;
  document.body.dataset.ready = 'false';
  try { await renderScreenInner(); } finally { if (mySeq === renderSeq) document.body.dataset.ready = 'true'; }
}

async function renderScreenInner() {
  if (!state.token || !$('#workspace')) return; // chưa đăng nhập: không có khung ứng dụng
  const id = SCREENS[state.screen] ? state.screen : 'quotation';
  const s = SCREENS[id];
  $$('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.screen === id));
  $('#pageTitle').textContent = s.title;
  $('#pageSubtitle').textContent = s.sub;
  await loadProjects();
  if (state.projectId && !currentProject()) state.projectId = null;
  renderProjectPicker();
  const ws = $('#workspace');
  if (s.needProject && !state.projectId) {
    ws.innerHTML = `<div class="panel" style="border-top:1px solid var(--line);border-radius:6px"><div class="empty">Hãy chọn dự án ở góc trên bên phải (hoặc tại màn hình "Mã dự án") để tiếp tục.</div></div>`;
    return;
  }
  try { await s.render(ws); } catch (e) { ws.innerHTML = `<div class="sched-errors">${h(e.message)}</div>`; }
}

window.addEventListener('hashchange', () => { state.screen = location.hash.slice(1) || 'quotation'; state.sel = {}; renderScreen(); });

// ---------------------------------------------------------- 1. Hồ sơ thầu
async function renderQuotation(ws) {
  const list = await api('GET', '/quotations');
  const qid = state.sel.quotationId === 'new' ? null : (state.sel.quotationId ?? list[0]?.id ?? null);
  const q = qid ? await api('GET', `/quotations/${qid}`) : { status: 'created', lines: [], customer_id: M('customers')[0]?.id, quotation_type: 'fixed_price', sales_unit: 'TLC', sales_tax_group: 'OUT10%' };
  const editable = !q.id || ['created', 'rejected'].includes(q.status);
  const s = q.status;
  ws.innerHTML = `
    ${ribbon([
      { act: 'new', label: 'Project quotation', icon: 'plus' },
      { act: 'opportunity', label: 'Tạo opportunity', icon: 'file-check', tone: 'blue', disabled: !q.id || q.opportunity_id },
      { act: 'convert', label: 'Chuyển thành dự án', icon: 'folder', tone: 'green', disabled: s !== 'confirmed' || q.project_id },
      { act: 'delete', label: 'Delete', icon: 'trash', tone: 'red', disabled: !q.id || !editable },
      { act: 'refresh', label: 'Refresh', icon: 'refresh', tone: 'green' },
    ])}
    <div class="panel">
      <div class="panel-head"><h2>Project quotations ${q.code ? '· ' + h(q.code) : '(mới)'}</h2>${pill(s, s === 'created' ? 'Đang lập hồ sơ' : undefined)}</div>
      <div class="form-layout">
        <div class="form-section" id="qForm">
          <h3>Thông tin khách hàng</h3>
          <div class="grid-3">
            ${field('Quotation type', 'quotation_type', q.quotation_type, { options: opts(Object.entries(LABELS.ptype).filter(([k]) => k !== 'internal').map(([value, label]) => ({ value, label })), q.quotation_type), readonly: !editable })}
            ${field('Sales unit', 'sales_unit', q.sales_unit, { readonly: !editable })}
            ${field('Valid until', 'valid_until', q.valid_until, { type: 'date', readonly: !editable })}
            ${field('Customer account', 'customer_id', q.customer_id, { options: customerOpts(q.customer_id), readonly: !editable })}
            ${field('Invoice account', 'invoice_customer_id', q.invoice_customer_id, { options: customerOpts(q.invoice_customer_id, '(như khách hàng)'), readonly: !editable })}
            ${field('Sales tax group', 'sales_tax_group', q.sales_tax_group, { options: opts(M('tax-groups').map((t) => ({ value: t.code, label: t.code })), q.sales_tax_group, { empty: '' }), readonly: !editable })}
            ${field('Quotation name', 'name', q.name, { wide: true, readonly: !editable })}
            ${field('Contact', 'contact', q.contact, { wide: true, placeholder: 'Người liên hệ / số điện thoại', readonly: !editable })}
            ${field('Delivery name', 'delivery_name', q.delivery_name, { wide: true, readonly: !editable })}
            ${field('Delivery address', 'delivery_address', q.delivery_address, { type: 'textarea', wide: true, readonly: !editable })}
          </div>
        </div>
        <aside class="side-card">
          <h3>Tóm tắt hồ sơ</h3>
          ${infoRow('Quotation', h(q.code || '(chưa lưu)'))}
          ${infoRow('Trạng thái', pill(s))}
          ${infoRow('Khách hàng', h(q.customer_account || ''))}
          ${infoRow('Cơ hội', h(q.opportunity_code || 'Chưa tạo'))}
          ${infoRow('Tổng giá vốn', fmtMoney(q.total_cost || 0))}
          ${infoRow('Tổng giá bán', fmtMoney(q.total_sales || 0))}
          ${infoRow(`Thuế (${fmtNum(q.tax_rate || 0)}%)`, fmtMoney(q.tax_amount || 0))}
          ${infoRow('Tổng giá trị', `<span style="color:var(--blue)">${fmtMoney(q.total_with_tax || 0)}</span>`)}
          ${infoRow('Lợi nhuận gộp', `${fmtMoney(q.margin || 0)} (${fmtNum(q.margin_pct || 0)}%)`)}
          ${q.project_code ? infoRow('Dự án', h(q.project_code)) : ''}
          <div class="btn-row" style="padding:0">
            ${editable ? btn('Lưu nháp', 'save', { ico: 'save' }) : ''}
            ${q.id && editable ? btn('Gửi phê duyệt', 'submit', { cls: 'primary', ico: 'send' }) : ''}
            ${s === 'submitted' && can('approver') ? btn('Duyệt', 'approve', { cls: 'success', ico: 'check' }) + btn('Từ chối', 'reject', { cls: 'danger', ico: 'trash' }) : ''}
            ${s === 'approved' ? btn('Gửi hồ sơ thầu', 'send', { cls: 'primary', ico: 'send' }) : ''}
            ${s === 'sent' ? btn('KH xác nhận', 'confirm', { cls: 'success', ico: 'check' }) : ''}
            ${['sent', 'approved'].includes(s) ? btn('Thua thầu', 'lost', { cls: 'danger' }) : ''}
          </div>
        </aside>
        <div class="form-section wide">
          <h3>Hạng mục dự toán (quotation lines)</h3>
          ${table(['#', { t: 'Mô tả', style: 'width:26%' }, 'Category', 'Item', { t: 'Số lượng', cls: 'right' }, 'ĐVT', { t: 'Đơn giá vốn', cls: 'right' }, { t: 'Đơn giá bán', cls: 'right' }, { t: 'Thành tiền bán', cls: 'right' }, ''],
            q.lines.map((l) => `<tr><td>${l.line_no}</td><td title="${h(l.description)}">${h(l.description)}</td><td>${h(l.category)}</td><td>${h(l.item_number || '')}</td><td class="right">${fmtNum(l.quantity)}</td><td>${h(l.unit || '')}</td><td class="right">${fmtMoney(l.cost_price)}</td><td class="right">${fmtMoney(l.sales_price)}</td><td class="right">${fmtMoney(l.sales_amount)}</td><td>${editable && q.id ? btn('Xóa', 'delLine', { cls: 'sm', data: `data-id="${l.id}"` }) : ''}</td></tr>`)
              .concat(editable && q.id ? [`<tr id="newLine"><td>+</td><td><input name="description" placeholder="Mô tả hạng mục"></td><td><select name="category">${categoryOpts('', null)}</select></td><td><select name="item_id">${opts(M('items').map((i) => ({ value: i.id, label: i.item_number })), '', { empty: '' })}</select></td><td><input name="quantity" data-type="number" value="1"></td><td><select name="unit">${unitOpts('')}</select></td><td><input name="cost_price" data-type="number" value="0"></td><td><input name="sales_price" data-type="number" value="0"></td><td></td><td>${btn('Thêm', 'addLine', { cls: 'sm primary' })}</td></tr>`] : []),
            'Lưu hồ sơ trước, sau đó thêm hạng mục')}
        </div>
        <div class="form-section wide">
          <h3>Danh sách hồ sơ thầu</h3>
          ${table(['Quotation', { t: 'Quotation name', style: 'width:28%' }, 'Quotation type', 'Customer account', { t: 'Tổng giá trị', cls: 'right' }, 'Quotation status', 'Dự án'],
            list.map((x) => `<tr class="clickable ${x.id === q.id ? 'selected' : ''}" data-act="pick" data-id="${x.id}"><td>${h(x.code)}</td><td>${h(x.name)}</td><td>${h(LABELS.ptype[x.quotation_type])}</td><td>${h(x.customer_account)}</td><td class="right">${fmtMoney(x.total_with_tax)}</td><td>${pill(x.status)}</td><td>${h(x.project_code || '')}</td></tr>`))}
        </div>
      </div>
      ${historyBlock(q.history)}
    </div>`;
  const wf = (action, msg, body) => run(() => api('POST', `/quotations/${q.id}/${action}`, body || {}), msg);
  bind(ws, {
    new: () => { state.sel.quotationId = 'new'; renderScreen(); },
    refresh: () => renderScreen(),
    pick: (el) => { state.sel.quotationId = Number(el.dataset.id); renderScreen(); },
    save: () => run(async () => {
      const body = formData($('#qForm'));
      if (q.id) await api('PUT', `/quotations/${q.id}`, body);
      else { const r = await api('POST', '/quotations', body); state.sel.quotationId = r.id; }
    }, 'Đã lưu hồ sơ thầu'),
    delete: () => openModal('Xóa hồ sơ thầu', `<p>Xóa hồ sơ thầu <b>${h(q.code)}</b>?</p>`, [{ label: 'Xóa', cls: 'danger', onClick: () => modalRun(async () => { await api('DELETE', `/quotations/${q.id}`); state.sel.quotationId = null; }, 'Đã xóa') }]),
    addLine: () => run(() => api('POST', `/quotations/${q.id}/lines`, formData($('#newLine'))), 'Đã thêm hạng mục'),
    delLine: (el) => run(() => api('DELETE', `/quotations/${q.id}/lines/${el.dataset.id}`), 'Đã xóa hạng mục'),
    submit: () => wf('submit', 'Đã gửi phê duyệt'),
    approve: () => wf('approve', 'Đã duyệt hồ sơ thầu'),
    reject: () => openModal('Từ chối hồ sơ thầu', field('Lý do', 'comment', '', { type: 'textarea' }), [{ label: 'Từ chối', cls: 'danger', onClick: (m) => modalRun(() => api('POST', `/quotations/${q.id}/reject`, formData(m)), 'Đã từ chối') }]),
    send: () => wf('send', 'Đã gửi hồ sơ thầu cho khách hàng'),
    confirm: () => wf('confirm', 'Khách hàng đã xác nhận'),
    lost: () => wf('lost', 'Đã ghi nhận thua thầu'),
    opportunity: () => openModal('Create opportunity', `<p><strong>Should an opportunity record be created?</strong></p><p>Hệ thống sẽ tạo opportunity liên kết với hồ sơ thầu ${h(q.code)}.</p>`,
      [{ label: 'Yes', cls: 'primary', onClick: () => modalRun(() => api('POST', `/quotations/${q.id}/opportunity`), 'Đã tạo opportunity') }]),
    convert: () => openModal('Chuyển hồ sơ thầu thành dự án thương mại', `<div class="grid-2">
        ${field('Project group', 'project_group', 'TM', { options: opts(['TM', 'NB'], 'TM') })}
        ${field('Ngày ký hợp đồng', 'sign_date', new Date().toISOString().slice(0, 10), { type: 'date' })}
        ${field('Start date', 'start_date', new Date().toISOString().slice(0, 10), { type: 'date' })}
        ${field('End date', 'end_date', '', { type: 'date' })}
        ${field('% giữ lại bảo hành', 'retention_pct', 5, { attrs: 'data-type="number"' })}</div>`,
      [{ label: 'Tạo hợp đồng & dự án', cls: 'primary', onClick: (m) => modalRun(async () => {
        const r = await api('POST', `/quotations/${q.id}/convert`, formData(m));
        toast(`Đã tạo hợp đồng ${r.contract.code} và dự án ${r.project.code}`);
        state.projectId = r.project.id; localStorage.setItem('pm_project', String(r.project.id));
      }) }]),
  });
}

// ----------------------------------------------------------- 2. Mã dự án
async function renderProject(ws) {
  const tab = state.sel.projectTab || 'all';
  const pid = state.sel.projectNew ? null : state.projectId;
  const p = pid ? await api('GET', `/projects/${pid}`) : { project_type: 'fixed_price', project_group: 'TM', start_date: new Date().toISOString().slice(0, 10), subproject_format: '-##', budget_control: 'warn', is_header: false };
  const contracts = await api('GET', '/contracts');
  const closed = p.status === 'closed';
  const nextStatus = { created: ['in_process'], in_process: ['finished'], finished: ['closed', 'in_process'] }[p.status] || [];
  ws.innerHTML = `
    ${ribbon([
      { act: 'new', label: 'Project', icon: 'plus' },
      { act: 'sub', label: 'Subproject', icon: 'branch', tone: 'green', disabled: !p.id || closed },
      { act: 'copy', label: 'Copy project', icon: 'copy', tone: 'gray', disabled: !p.id },
      { act: 'delete', label: 'Delete', icon: 'trash', tone: 'red', disabled: !p.id },
      { act: 'status', label: 'Đổi trạng thái', icon: 'check', tone: 'blue', disabled: !p.id || !nextStatus.length },
    ])}
    <div class="panel">
      <div class="panel-head"><h2>Projects - ${p.id ? h(p.code + ' : ' + p.name) : 'tạo mã dự án'}</h2>${p.id ? pill(p.status) + ` <span class="muted">Hoàn thành ${fmtNum(p.percent_complete)}%</span>` : ''}</div>
      <div class="split" id="pForm">
        <div class="form-section">
          <h3>${p.id ? 'Project' : 'New project'}</h3>
          <div class="grid-3">
            ${field('Project type', 'project_type', p.project_type, { options: opts(Object.entries(LABELS.ptype).map(([value, label]) => ({ value, label })), p.project_type), readonly: closed })}
            ${p.id ? ro('Project ID', p.code) : field('Project ID', 'code', '', { placeholder: 'Tự sinh theo nhóm' })}
            ${field('Project group', 'project_group', p.project_group, { options: opts([{ value: 'TM', label: 'TM - Thương mại' }, { value: 'NB', label: 'NB - Nội bộ' }], p.project_group), readonly: !!p.id })}
            ${field('Project name', 'name', p.name, { wide: true, readonly: closed })}
            ${field('Project contract ID', 'contract_id', p.contract_id, { options: opts(contracts.map((c) => ({ value: c.id, label: `${c.code} - ${c.customer_account}` })), p.contract_id, { empty: '' }), readonly: closed })}
            ${field('Customer', 'customer_id', p.customer_id, { options: customerOpts(p.customer_id, ''), readonly: closed })}
            ${field('Project manager', 'manager_id', p.manager_id, { options: workerOpts(p.manager_id), readonly: closed })}
            ${field('Start date', 'start_date', p.start_date, { type: 'date', readonly: closed })}
            ${field('End date', 'end_date', p.end_date, { type: 'date', readonly: closed })}
            ${field('Department', 'department', p.department, { options: deptOpts(p.department), readonly: closed })}
            ${field('Location', 'location', p.location, { wide: true, readonly: closed })}
          </div>
          <div class="btn-row">${closed ? '' : btn(p.id ? 'Lưu dự án' : 'Tạo dự án', 'save', { cls: 'primary', ico: 'save' })}</div>
        </div>
        <div class="form-section">
          <h3>Project hierarchy & kiểm soát</h3>
          <div class="grid-2">
            ${ro('Parent project', p.parent_code || '')}
            ${field('Subproject ID format', 'subproject_format', p.subproject_format, { readonly: closed })}
            ${field('Header', 'is_header', p.is_header ? 'true' : 'false', { options: opts([{ value: 'false', label: 'No' }, { value: 'true', label: 'Yes' }], String(p.is_header)), readonly: closed })}
            ${field('Kiểm soát ngân sách', 'budget_control', p.budget_control, { options: opts([{ value: 'off', label: 'Không kiểm soát' }, { value: 'warn', label: 'Cảnh báo khi vượt' }, { value: 'block', label: 'Chặn khi vượt' }], p.budget_control), readonly: closed })}
            ${field('Duyệt ngân sách', 'budget_auto_approve', String(p.budget_auto_approve), { options: opts([{ value: 'false', label: 'Người dùng được phân quyền duyệt' }, { value: 'true', label: 'Hệ thống tự duyệt' }], String(p.budget_auto_approve)), readonly: closed })}
            ${ro('Hồ sơ thầu', p.quotation_code || '')}
          </div>
          ${p.id ? `<div style="padding:0 12px 12px">${infoRow('Ngân sách đã duyệt', fmtMoney(p.approved_budget))}${infoRow('Chi phí thực tế', fmtMoney(p.actual_cost))}${infoRow('Doanh thu kế hoạch', fmtMoney(p.forecast_revenue))}${infoRow('Doanh thu đã xuất HĐ', fmtMoney(p.actual_revenue))}</div>` : ''}
        </div>
      </div>
      <div class="tabs">${[['all', 'All projects'], ['contracts', 'Project contracts']].map(([k, l]) => `<button class="tab ${tab === k ? 'active' : ''}" data-act="tab" data-tab="${k}">${l}</button>`).join('')}</div>
      <div style="padding:16px">
      ${tab === 'all'
        ? table(['Project ID', { t: 'Project name', style: 'width:28%' }, 'Legal entity', 'Project contract ID', 'Customer name', 'Project type', 'Status'],
          (state.projects || []).map((x) => `<tr class="clickable ${x.id === pid ? 'selected' : ''}" data-act="pick" data-id="${x.id}"><td>${h(x.code)}</td><td>${h(x.name)}</td><td>${h(x.legal_entity)}</td><td>${h(x.contract_code || '')}</td><td>${h(x.customer_name || '')}</td><td>${h(LABELS.ptype[x.project_type])}</td><td>${pill(x.status)}</td></tr>`))
        : `<div id="ctForm" class="grid-4" style="padding:0 0 12px">
            ${field('Tên hợp đồng', 'name', '', { wide: true })}
            ${field('Khách hàng', 'customer_id', '', { options: customerOpts('') })}
            ${field('Giá trị hợp đồng', 'contract_value', '', { attrs: 'data-type="number"' })}
            ${field('Ngày ký', 'sign_date', '', { type: 'date' })}
            ${field('% giữ lại', 'retention_pct', '5', { attrs: 'data-type="number"' })}
            ${field('Bắt đầu', 'start_date', '', { type: 'date' })}
            ${field('Kết thúc', 'end_date', '', { type: 'date' })}
            ${field('Trạng thái', 'status', 'active', { options: opts([{ value: 'draft', label: 'Draft' }, { value: 'active', label: 'Active' }, { value: 'closed', label: 'Closed' }], 'active') })}
            <div class="field" style="align-self:end">${btn('Tạo hợp đồng', 'addContract', { cls: 'primary', ico: 'plus' })}</div></div>
          ${table(['Contract ID', { t: 'Tên hợp đồng', style: 'width:28%' }, 'Khách hàng', { t: 'Giá trị', cls: 'right' }, 'Ngày ký', '% giữ lại', 'Dự án', 'Trạng thái'],
            contracts.map((c) => `<tr><td>${h(c.code)}</td><td>${h(c.name)}</td><td>${h(c.customer_name)}</td><td class="right">${fmtMoney(c.contract_value)}</td><td>${fmtDate(c.sign_date)}</td><td>${fmtNum(c.retention_pct)}</td><td>${h(c.projects || '')}</td><td>${pill(c.status)}</td></tr>`))}`}
      </div>
      ${historyBlock(p.history)}
    </div>`;
  const body = () => { const b = formData($('#pForm')); b.is_header = b.is_header === 'true'; b.budget_auto_approve = b.budget_auto_approve === 'true'; return b; };
  bind(ws, {
    tab: (el) => { state.sel.projectTab = el.dataset.tab; renderScreen(); },
    new: () => { state.sel.projectNew = true; renderScreen(); },
    pick: (el) => { state.sel.projectNew = false; selectProject(Number(el.dataset.id)); },
    save: () => run(async () => {
      if (p.id) await api('PUT', `/projects/${p.id}`, body());
      else { const r = await api('POST', '/projects', body()); state.sel.projectNew = false; state.projectId = r.id; localStorage.setItem('pm_project', String(r.id)); }
    }, 'Đã lưu dự án'),
    sub: () => openModal('Create a subproject', `<div class="grid-2">${ro('Parent project', p.code)}${ro('Project type', LABELS.ptype[p.project_type])}${field('Project name', 'name', `${p.name} [GĐ ]`, { wide: true })}${field('Start date', 'start_date', p.start_date, { type: 'date' })}${field('End date', 'end_date', p.end_date, { type: 'date' })}</div>`,
      [{ label: 'OK', cls: 'primary', onClick: (m) => modalRun(async () => { const r = await api('POST', `/projects/${p.id}/subprojects`, formData(m)); toast(`Đã tạo dự án phụ ${r.code}`); }) }]),
    copy: () => openModal('Copy project', `<div class="grid-2">${field('Tên dự án mới', 'name', `${p.name} (bản sao)`, { wide: true })}${field('Start date mới', 'start_date', p.start_date, { type: 'date' })}</div><p class="muted">Sao chép thông tin dự án, WBS và quan hệ phụ thuộc giữa các task.</p>`,
      [{ label: 'Copy', cls: 'primary', onClick: (m) => modalRun(async () => { const r = await api('POST', `/projects/${p.id}/copy`, formData(m)); toast(`Đã tạo dự án ${r.code}`); }) }]),
    delete: () => openModal('Xóa dự án', `<p>Xóa dự án <b>${h(p.code)}</b>? Thao tác không thể hoàn tác.</p>`,
      [{ label: 'Xóa', cls: 'danger', onClick: () => modalRun(async () => { await api('DELETE', `/projects/${p.id}`); state.projectId = null; localStorage.removeItem('pm_project'); }, 'Đã xóa dự án') }]),
    status: () => openModal('Đổi trạng thái dự án', `<div class="grid-2">${ro('Hiện tại', LABELS.status[p.status])}${field('Trạng thái mới', 'status', nextStatus[0], { options: opts(nextStatus.map((x) => ({ value: x, label: LABELS.status[x] })), nextStatus[0]) })}${field('Ghi chú', 'comment', '', { type: 'textarea', wide: true })}</div>`,
      [{ label: 'Cập nhật', cls: 'primary', onClick: (m) => modalRun(() => api('POST', `/projects/${p.id}/status`, formData(m)), 'Đã cập nhật trạng thái') }]),
    addContract: () => run(() => api('POST', '/contracts', formData($('#ctForm'))), 'Đã tạo hợp đồng'),
  });
}

// ------------------------------------------------------------ 3. WBS & task
async function renderWbs(ws) {
  const { project, tasks, scheduling_errors: errs } = await api('GET', `/projects/${state.projectId}/tasks`);
  const t = tasks.find((x) => x.id === state.sel.taskId) || tasks.find((x) => !x.is_parent) || tasks[0];
  const level = (x) => x.wbs_code.split('.').length - 1;
  const closed = project.status === 'closed';
  ws.innerHTML = `
    ${ribbon([
      { act: 'add', label: 'Task', icon: 'plus', disabled: closed },
      { act: 'complete', label: 'Mark as complete', icon: 'check', tone: 'gray', disabled: !t || t.is_parent || closed },
      { act: 'delete', label: 'Delete', icon: 'trash', tone: 'red', disabled: !t || closed },
      { act: 'outdent', label: 'Outdent', icon: 'grid', tone: 'gray', disabled: !t || !t.parent_id || closed },
      { act: 'indent', label: 'Indent', icon: 'branch', tone: 'gray', disabled: !t || closed },
      { act: 'refresh', label: 'Task scheduling', icon: 'refresh', tone: 'blue' },
    ])}
    <div class="panel">
      <div class="panel-head"><h2>Work breakdown structure</h2><span class="status blue">Project ID: ${h(project.code)}</span></div>
      ${errs.length ? `<div class="sched-errors"><b>Scheduling errors (${errs.length}):</b><br>${errs.map((e) => h(e.message)).join('<br>')}</div>` : ''}
      <div style="padding:0 16px 16px">
        ${table([{ t: 'WBS ID', style: 'width:70px' }, { t: 'Task name', style: 'width:24%' }, 'Predecessors', 'Category', 'Start', 'Finish', { t: 'Effort', cls: 'right' }, { t: 'Duration', cls: 'right' }, { t: 'Resources', cls: 'right' }, 'Status'],
          tasks.map((x) => `<tr class="clickable ${x.is_parent ? 'parent-row' : ''} ${t && x.id === t.id ? 'selected' : ''}" data-act="pick" data-id="${x.id}"><td>${h(x.wbs_code)}</td><td class="indent-${Math.min(3, level(x))}" title="${h(x.name)}">${h(x.name)}</td><td>${h(x.predecessors)}</td><td>${h(x.category || '')}</td><td>${fmtDate(x.start_date)}</td><td>${fmtDate(x.finish_date)}</td><td class="right">${fmtMoney(x.effort_hours)}</td><td class="right">${fmtMoney(x.duration_days)}</td><td class="right">${x.is_parent ? '' : fmtMoney(x.num_resources)}</td><td>${pill(x.status)}</td></tr>`),
          'Dự án chưa có task. Bấm "Task" để tạo hạng mục công việc.')}
      </div>
      ${t ? `<div class="form-layout">
        <div class="form-section" id="tForm">
          <h3>Line details for ${h(t.wbs_code)}: ${h(t.name)}</h3>
          <div class="grid-4">
            ${ro('Activity number', t.activity_number)}
            ${field('Task name', 'name', t.name, { readonly: closed })}
            ${field('Category', 'category', t.category, { options: categoryOpts(t.category, null, ''), readonly: closed })}
            ${field('Number of resources', 'num_resources', t.num_resources, { type: 'number', readonly: t.is_parent || closed })}
            ${field('Start', 'start_date', t.start_date, { type: 'date', readonly: t.is_parent || closed })}
            ${field('Finish', 'finish_date', t.finish_date, { type: 'date', readonly: t.is_parent || closed })}
            ${field('Effort (giờ)', 'effort_hours', t.effort_hours, { readonly: t.is_parent || closed, placeholder: 'Tự tính = ngày công x 8h x nguồn lực' })}
            ${ro('Duration (ngày công)', fmtMoney(t.duration_days))}
            ${field('Predecessors (mã WBS, cách nhau bởi dấu phẩy)', 'predecessors', t.predecessors, { wide: true, readonly: closed })}
          </div>
        </div>
        <aside class="side-card">
          <h3>Thông tin lập kế hoạch</h3>
          ${infoRow('Cost tracking', 'On')}${infoRow('Effort tracking', 'On')}
          ${infoRow('Scheduling errors', errs.length ? `<span style="color:var(--red)">${errs.length}</span>` : 'Không')}
          ${infoRow('Lịch làm việc', 'Thứ 2 - Thứ 7, 8h/ngày')}
          ${infoRow('% hoàn thành', fmtNum(t.percent_complete) + '%')}
          ${closed ? '' : btn('Lưu WBS', 'save', { cls: 'primary', ico: 'save' })}
        </aside></div>` : ''}
    </div>`;
  const predIds = (str) => String(str || '').split(',').map((s) => s.trim()).filter(Boolean).map((code) => {
    const f = tasks.find((x) => x.wbs_code === code);
    if (!f) throw new Error(`Không tìm thấy task WBS ${code}`);
    return f.id;
  });
  bind(ws, {
    pick: (el) => { state.sel.taskId = Number(el.dataset.id); renderScreen(); },
    refresh: () => renderScreen(),
    save: () => run(async () => {
      const b = formData($('#tForm'));
      b.predecessor_ids = predIds(b.predecessors); delete b.predecessors;
      if (b.effort_hours !== undefined && Number(String(b.effort_hours).replace(/,/g, '')) === Number(t.effort_hours) && (b.start_date !== t.start_date || b.finish_date !== t.finish_date || Number(b.num_resources) !== Number(t.num_resources))) delete b.effort_hours;
      if (b.effort_hours !== undefined) b.effort_hours = Number(String(b.effort_hours).replace(/,/g, ''));
      if (t.is_parent) { delete b.start_date; delete b.finish_date; delete b.effort_hours; }
      await api('PUT', `/tasks/${t.id}`, b);
    }, 'Đã lưu WBS'),
    add: () => openModal('Thêm task', `<div class="grid-2">
        ${field('Task name', 'name', '', { wide: true })}
        ${field('Task cha', 'parent_id', '', { options: opts(tasks.map((x) => ({ value: x.id, label: `${x.wbs_code} ${x.name}` })), t && t.is_parent ? t.id : '', { empty: '(cấp cao nhất)' }) })}
        ${field('Category', 'category', '', { options: categoryOpts('', null, '') })}
        ${field('Start', 'start_date', t?.finish_date || project.start_date, { type: 'date' })}
        ${field('Finish', 'finish_date', t?.finish_date || project.start_date, { type: 'date' })}
        ${field('Number of resources', 'num_resources', 1, { type: 'number' })}
        ${field('Predecessors (mã WBS)', 'predecessors', '')}</div>`,
      [{ label: 'Tạo task', cls: 'primary', onClick: (m) => modalRun(async () => {
        const b = formData(m); b.predecessor_ids = predIds(b.predecessors); delete b.predecessors;
        const r = await api('POST', `/projects/${state.projectId}/tasks`, b); state.sel.taskId = r.id;
      }, 'Đã tạo task') }]),
    complete: () => run(() => api('POST', `/tasks/${t.id}/complete`, {}), 'Đã đánh dấu hoàn thành'),
    delete: () => openModal('Xóa task', `<p>Xóa task <b>${h(t.wbs_code)} ${h(t.name)}</b>${t.is_parent ? ' và toàn bộ task con' : ''}?</p>`,
      [{ label: 'Xóa', cls: 'danger', onClick: () => modalRun(async () => { await api('DELETE', `/tasks/${t.id}`); state.sel.taskId = null; }, 'Đã xóa task') }]),
    indent: () => run(() => api('POST', `/tasks/${t.id}/indent`), 'Đã thụt lề'),
    outdent: () => run(() => api('POST', `/tasks/${t.id}/outdent`), 'Đã giảm lề'),
  });
}

// -------------------------------------------------------- 4. Phân bổ nguồn lực
async function renderResource(ws) {
  const { tasks } = await api('GET', `/projects/${state.projectId}/tasks`);
  const leaves = tasks.filter((x) => !x.is_parent);
  const t = leaves.find((x) => x.id === state.sel.taskId) || leaves[0];
  if (!t) { ws.innerHTML = '<div class="panel" style="border-top:1px solid var(--line)"><div class="empty">Dự án chưa có task chi tiết để phân bổ.</div></div>'; return; }
  const f = state.sel.resFilter || { view: 'weeks' };
  const qs = new URLSearchParams({ start: t.start_date, end: t.finish_date, view: f.view, ...(f.department ? { department: f.department } : {}), ...(f.legal_entity ? { legal_entity: f.legal_entity } : {}) });
  const [avail, assigns] = await Promise.all([api('GET', `/workers/availability?${qs}`), api('GET', `/tasks/${t.id}/assignments`)]);
  const active = assigns.filter((a) => a.status === 'active');
  const remaining = Math.max(0, t.effort_hours - active.reduce((s, a) => s + Number(a.hours), 0));
  const selA = active.find((a) => a.id === state.sel.assignmentId);
  const periods = avail[0]?.periods || [];
  ws.innerHTML = `
    ${ribbon([
      { act: 'auto', label: 'Assign automatically', icon: 'user-plus', tone: 'green', disabled: remaining <= 0 },
      { act: 'assign', label: 'Assign worker', icon: 'user-plus', tone: 'blue', disabled: remaining <= 0 },
      { act: 'cancel', label: 'Cancel assignment', icon: 'trash', tone: 'gray', disabled: !selA },
      { act: 'harden', label: 'Hard book', icon: 'check', disabled: !selA || selA.booking_type !== 'soft' },
      { act: 'assignSoft', label: 'Soft book', icon: 'clock', disabled: remaining <= 0 },
    ])}
    <div class="panel">
      <div class="panel-head"><h2>Worker assignment</h2>${btn('Chọn nhân sự', 'assign', { cls: 'primary', ico: 'user-plus', disabled: remaining <= 0 })}</div>
      <div class="form-layout">
        <div class="form-section">
          <h3>Thông tin task</h3>
          <div class="grid-3">
            ${field('Activity name', 'task', t.id, { options: opts(leaves.map((x) => ({ value: x.id, label: `${x.wbs_code} ${x.name}` })), t.id), attrs: 'data-act="pickTask"' })}
            ${ro('Start date', fmtDate(t.start_date))}${ro('End date', fmtDate(t.finish_date))}
            ${ro('Total hard booked hours', fmtMoney(t.hard_booked))}${ro('Total soft booked hours', fmtMoney(t.soft_booked))}${ro('Remaining effort (chưa phân bổ)', fmtMoney(remaining))}
          </div>
        </div>
        <aside class="side-card"><h3>Legend</h3>
          ${infoRow('Available (≥ 75% trống)', '<span style="color:var(--green)">Green</span>')}
          ${infoRow('Partially available (50-75%)', '<span style="color:var(--amber)">Yellow</span>')}
          ${infoRow('Booked (< 50%)', '<span style="color:var(--red)">Red</span>')}
        </aside>
        <div class="form-section wide">
          <h3>Worker search criteria</h3>
          <div class="grid-4" id="resFilter">
            ${field('Worker', 'worker', '', { options: workerOpts('', 'Any worker'), attrs: 'disabled' })}
            ${field('Legal entity', 'legal_entity', f.legal_entity, { options: opts(M('legal-entities').map((x) => ({ value: x.code, label: x.code })), f.legal_entity, { empty: 'Any legal entity' }), attrs: 'data-act="filter"' })}
            ${field('Department', 'department', f.department, { options: deptOpts(f.department, 'Any department'), attrs: 'data-act="filter"' })}
            ${field('Date range view', 'view', f.view, { options: opts([{ value: 'weeks', label: 'Weeks' }, { value: 'days', label: 'Days' }], f.view), attrs: 'data-act="filter"' })}
          </div>
          <div class="worker-capacity" style="padding:12px">
            ${avail.map((w) => `<div class="worker-line"><strong>${h(w.full_name)}</strong><div class="bar ${w.status === 'partial' ? 'warn' : w.status === 'booked' ? 'busy' : ''}" title="Trống ${fmtNum(w.available_hours)}/${fmtNum(w.capacity_hours)} giờ"><i style="width:${Math.max(2, w.percent_available)}%"></i></div><span>${h(LABELS.status[w.status])} · trống ${fmtNum(w.percent_available)}%</span></div>`).join('') || '<div class="empty">Không có nhân sự phù hợp</div>'}
          </div>
          <div style="padding:0 12px 12px">${table(['Worker', ...periods.slice(0, 12).map((p) => `${fmtDate(p.start).slice(0, 5)}-${fmtDate(p.end).slice(0, 5)}`)],
            avail.map((w) => `<tr><td>${h(w.full_name)}</td>${w.periods.slice(0, 12).map((p) => `<td class="center" style="color:${p.percent_available >= 75 ? 'var(--green)' : p.percent_available >= 50 ? 'var(--amber)' : 'var(--red)'}">${fmtNum(p.percent_available)}%</td>`).join('')}</tr>`))}</div>
        </div>
        <div class="form-section wide">
          <h3>Nhân sự đã phân bổ cho task</h3>
          ${table(['Worker', 'Booking', 'Từ ngày', 'Đến ngày', { t: 'Số giờ', cls: 'right' }, 'Trạng thái'],
            assigns.map((a) => `<tr class="${a.status === 'active' ? 'clickable' : ''} ${selA && a.id === selA.id ? 'selected' : ''}" ${a.status === 'active' ? `data-act="pickA" data-id="${a.id}"` : ''}><td>${h(a.full_name)}</td><td>${a.booking_type === 'hard' ? 'Hard book' : 'Soft book'}</td><td>${fmtDate(a.start_date)}</td><td>${fmtDate(a.end_date)}</td><td class="right">${fmtMoney(a.hours)}</td><td>${pill(a.status)}</td></tr>`), 'Chưa phân bổ nhân sự')}
        </div>
      </div>
    </div>`;
  const assignModal = (bt) => openModal('Worker assignment', `${table(['', 'Worker', 'Legal entity', 'Availability', { t: 'Giờ trống', cls: 'right' }],
      avail.map((w) => `<tr><td><input type="checkbox" class="wsel" value="${w.worker_id}" ${active.some((a) => a.worker_id === w.worker_id) ? 'disabled' : ''}></td><td>${h(w.full_name)}</td><td>${h(w.legal_entity)}</td><td>${pill(w.status)}</td><td class="right">${fmtMoney(w.available_hours)}</td></tr>`))}
      <div class="grid-2" style="padding:12px 0 0">${field('Booking type', 'booking_type', bt, { options: opts([{ value: 'soft', label: 'Soft book' }, { value: 'hard', label: 'Hard book' }], bt) })}${field('Số giờ / người (để trống = tự tính)', 'hours', '', { attrs: 'data-type="number"' })}</div>`,
    [{ label: 'Xác nhận phân bổ', cls: 'primary', onClick: (m) => modalRun(async () => {
      const ids = $$('.wsel:checked', m).map((x) => Number(x.value));
      if (!ids.length) throw new Error('Chọn ít nhất 1 nhân sự');
      const b = formData($('.grid-2', m));
      for (const wid of ids) await api('POST', `/tasks/${t.id}/assignments`, { worker_id: wid, ...b });
    }, 'Đã phân bổ nhân sự') }]);
  bind(ws, {
    pickTask: (el) => { state.sel.taskId = Number(el.value); state.sel.assignmentId = null; renderScreen(); },
    filter: () => { state.sel.resFilter = formData($('#resFilter')); renderScreen(); },
    pickA: (el) => { state.sel.assignmentId = Number(el.dataset.id); renderScreen(); },
    auto: () => run(async () => { const r = await api('POST', `/tasks/${t.id}/assign-auto`, { booking_type: 'soft', ...(f.department ? { department: f.department } : {}) }); if (r.unassigned_hours > 0) toast(`Còn ${r.unassigned_hours} giờ chưa phân bổ được`, 'warn'); }, 'Đã tự động phân bổ'),
    assign: () => assignModal('soft'),
    assignSoft: () => assignModal('soft'),
    cancel: () => run(() => api('POST', `/assignments/${selA.id}/cancel`), 'Đã hủy phân bổ'),
    harden: () => run(() => api('POST', `/assignments/${selA.id}/harden`), 'Đã chuyển sang hard book'),
  });
}

// ------------------------------------------------------ 5. Tiến độ & chất lượng
async function renderProgress(ws) {
  const { project, tasks } = await api('GET', `/projects/${state.projectId}/tasks`);
  const leaves = tasks.filter((x) => !x.is_parent);
  const t = tasks.find((x) => x.id === state.sel.taskId) || leaves.find((x) => x.status !== 'completed') || tasks[0];
  const allIssues = await api('GET', `/projects/${state.projectId}/issues`);
  const open = allIssues.filter((i) => i.status === 'open');
  const issues = t ? allIssues.filter((i) => i.task_id === t.id) : [];
  const closed = project.status === 'closed';
  ws.innerHTML = `
    ${ribbon([
      { act: 'refresh', label: 'Effort tracking view', icon: 'clock', tone: 'green' },
      { act: 'gotoCost', label: 'Cost tracking view', icon: 'wallet', tone: 'blue' },
      { act: 'save', label: 'Update progress', icon: 'refresh', disabled: !t || t.is_parent || closed },
      { act: 'issue', label: 'Quality issue', icon: 'trash', tone: 'red', disabled: !t || t.is_parent || closed },
    ])}
    <div class="panel">
      <div class="panel-head"><h2>Cập nhật tiến độ và chất lượng</h2>${open.length ? `<span class="status amber">Có ${open.length} lỗi cần khắc phục</span>` : '<span class="status green">Không có lỗi tồn đọng</span>'}</div>
      <div class="split">
        <div class="form-section"><h3>Danh sách task</h3>
          ${table([{ t: 'WBS', style: 'width:60px' }, { t: 'Task', style: 'width:30%' }, 'Status', { t: '% complete', cls: 'right' }, 'Quality result', { t: 'Remaining effort', cls: 'right' }, 'Lỗi'],
            tasks.map((x) => `<tr class="clickable ${x.is_parent ? 'parent-row' : ''} ${t && x.id === t.id ? 'selected' : ''}" data-act="pick" data-id="${x.id}"><td>${h(x.wbs_code)}</td><td title="${h(x.name)}">${h(x.name)}</td><td>${pill(x.status)}</td><td class="right">${fmtNum(x.percent_complete)}%</td><td>${x.is_parent ? '' : pill(x.inspection_result, x.inspection_result === 'pending' ? 'Pending' : undefined)}</td><td class="right">${fmtMoney(x.remaining_effort)}</td><td class="center">${x.open_issues || ''}</td></tr>`))}
        </div>
        ${t ? `<div class="form-section"><h3>Update task progress${t.is_parent ? ' (task tổng hợp - tự tính)' : ''}</h3>
          <div class="grid-2" id="prForm">
            ${ro('Task', `${t.wbs_code} ${t.name}`)}
            ${field('Status', 'status', t.status, { options: opts(['not_started', 'in_process', 'completed', 'delayed', 'on_hold'].map((s) => ({ value: s, label: LABELS.status[s] })), t.status), readonly: t.is_parent || closed })}
            ${field('Percent complete', 'percent_complete', t.percent_complete, { type: 'number', readonly: t.is_parent || closed, attrs: 'min="0" max="100"' })}
            ${field('Remaining effort', 'remaining_effort', '', { placeholder: fmtMoney(t.remaining_effort), readonly: t.is_parent || closed, attrs: 'data-type="number"' })}
            ${field('Actual start', 'actual_start', t.actual_start, { type: 'date', readonly: t.is_parent || closed })}
            ${field('Actual finish', 'actual_finish', t.actual_finish, { type: 'date', readonly: t.is_parent || closed })}
            ${field('Inspection', 'inspection_result', t.inspection_result, { options: opts(['pending', 'accepted', 'rejected', 'rework'].map((s) => ({ value: s, label: LABELS.status[s] })), t.inspection_result), readonly: t.is_parent || closed })}
            ${ro('Defect count (đang mở)', String(issues.filter((i) => i.status === 'open').length))}
            ${field('Quality note', 'quality_note', t.quality_note, { type: 'textarea', wide: true, readonly: t.is_parent || closed })}
          </div>
          <div class="btn-row">${t.is_parent || closed ? '' : btn('Cập nhật', 'save', { cls: 'primary', ico: 'refresh' })}</div>
          <h3 style="border-top:1px solid var(--line)">Lỗi chất lượng của task</h3>
          <div style="padding:12px">${table(['Mô tả', 'Mức độ', 'Hạn xử lý', 'Trạng thái', ''],
            issues.map((i) => `<tr><td title="${h(i.title)}">${h(i.title)}</td><td>${h(i.severity)}</td><td>${fmtDate(i.due_date)}</td><td>${pill(i.status)}</td><td>${i.status === 'open' && !closed ? btn('Đã khắc phục', 'resolve', { cls: 'sm success', data: `data-id="${i.id}"` }) : ''}</td></tr>`), 'Không có lỗi')}</div>
        </div>` : ''}
      </div>
    </div>`;
  bind(ws, {
    refresh: () => renderScreen(),
    gotoCost: () => { location.hash = 'cost'; },
    pick: (el) => { state.sel.taskId = Number(el.dataset.id); renderScreen(); },
    save: () => run(() => { const b = formData($('#prForm')); b.percent_complete = Number(b.percent_complete); return api('POST', `/tasks/${t.id}/progress`, b); }, 'Đã cập nhật tiến độ'),
    issue: () => openModal('Ghi nhận lỗi chất lượng', `<div class="grid-2">${field('Mô tả lỗi', 'title', '', { wide: true })}${field('Mức độ', 'severity', 'medium', { options: opts(['low', 'medium', 'high', 'critical'], 'medium') })}${field('Hạn xử lý', 'due_date', '', { type: 'date' })}</div>`,
      [{ label: 'Ghi nhận', cls: 'danger', onClick: (m) => modalRun(() => api('POST', `/tasks/${t.id}/issues`, formData(m)), 'Đã ghi nhận lỗi') }]),
    resolve: (el) => run(() => api('POST', `/issues/${el.dataset.id}/resolve`), 'Đã khắc phục lỗi'),
  });
}

// ---------------------------------------------------------- 6. Chi phí
async function renderCost(ws) {
  const tab = state.sel.costTab || 'item';
  const { project, tasks } = await api('GET', `/projects/${state.projectId}/tasks`);
  const closed = project.status === 'closed';
  const taskOpts = (v) => opts(tasks.map((x) => ({ value: x.id, label: `${x.activity_number} - ${x.wbs_code} ${x.name}` })), v, { empty: '' });
  const today = new Date().toISOString().slice(0, 10);
  let body;
  if (tab === 'actual') {
    const trans = await api('GET', `/projects/${state.projectId}/transactions`);
    body = `<div class="form-layout"><div class="form-section wide" id="acForm"><h3>Ghi nhận chi phí thực tế (kiểm soát ngân sách: ${h(project.budget_control)})</h3><div class="grid-4">
        ${field('Loại', 'transaction_type', 'expense', { options: opts(['hour', 'item', 'expense'].map((x) => ({ value: x, label: LABELS.ttype[x] })), 'expense') })}
        ${field('Category', 'category', '', { options: categoryOpts('', null) })}
        ${field('Activity', 'task_id', '', { options: taskOpts('') })}
        ${field('Ngày', 'trans_date', today, { type: 'date' })}
        ${field('Nhân sự (giờ công)', 'worker_id', '', { options: workerOpts('') })}
        ${field('Vật tư', 'item_id', '', { options: opts(M('items').map((i) => ({ value: i.id, label: `${i.item_number} - ${i.name}` })), '', { empty: '' }) })}
        ${field('Số lượng', 'quantity', '1', { attrs: 'data-type="number"' })}
        ${field('Số tiền (để trống = tự tính)', 'amount', '', { attrs: 'data-type="number"' })}
        ${field('Diễn giải', 'description', '', { wide: true })}</div>
        <div class="btn-row">${closed ? '' : btn('Ghi nhận', 'addActual', { cls: 'primary', ico: 'plus' })}</div></div>
      <div class="form-section wide"><h3>Giao dịch thực tế</h3>${table(['Mã', 'Ngày', 'Loại', 'Category', 'Activity', 'Diễn giải', { t: 'SL', cls: 'right' }, { t: 'Số tiền', cls: 'right' }, 'Vượt NS'],
        trans.map((x) => `<tr><td>${h(x.code)}</td><td>${fmtDate(x.trans_date)}</td><td>${h(LABELS.ttype[x.transaction_type])}</td><td>${h(x.category || '')}</td><td>${h(x.wbs_code || '')}</td><td title="${h(x.description)}">${h(x.description || '')}</td><td class="right">${fmtNum(x.quantity)}</td><td class="right">${fmtMoney(x.amount)}</td><td>${x.over_budget ? pill('rejected', 'Vượt') : ''}</td></tr>`))}</div></div>`;
  } else {
    const list = await api('GET', `/projects/${state.projectId}/forecasts?type=${tab}`);
    const sel = list.find((x) => x.id === state.sel.forecastId);
    const f = sel || { project_date: today, quantity: 1, line_property: '01', forecast_model: '01', currency: 'VND' };
    body = `<div class="form-layout">
      <div class="form-section" id="fcForm"><h3>Project identification ${sel ? '· ' + h(sel.transaction_code) : '(dòng mới)'}</h3><div class="grid-3">
        ${field('Project date', 'project_date', f.project_date, { type: 'date' })}
        ${ro('Project ID', project.code)}
        ${field('Funding source', 'funding_source', f.funding_source)}
        ${field('Activity number', 'task_id', f.task_id, { options: taskOpts(f.task_id) })}
        ${field('Category', 'category', f.category, { options: categoryOpts(f.category, tab, tab === 'item' ? '(theo vật tư)' : undefined) })}
        ${tab === 'item' ? field('Item number', 'item_id', f.item_id, { options: opts(M('items').map((i) => ({ value: i.id, label: `${i.item_number} - ${i.name}` })), f.item_id, { empty: '' }) }) : ''}
        ${tab === 'hour' ? field('Worker', 'worker_id', f.worker_id, { options: workerOpts(f.worker_id) }) : ''}
        ${field('Line property', 'line_property', f.line_property, { options: opts(['01', '02'], f.line_property) })}
        ${field('Forecast model', 'forecast_model', f.forecast_model, { options: opts(M('forecast-models').map((m) => ({ value: m.code, label: `${m.code} - ${m.name}` })), f.forecast_model) })}
        ${sel ? ro('Transaction ID', sel.transaction_code) : ''}
        ${field('Description', 'description', f.description, { wide: true })}
      </div></div>
      <div class="form-section"><h3>Cost price / Sales price</h3><div class="grid-2" id="fcPrice">
        ${field(tab === 'hour' ? 'Số giờ' : 'Sales quantity', 'quantity', f.quantity, { num: true })}
        ${field('Cost price (đơn giá)', 'cost_price', sel ? f.cost_price : '', { num: true, placeholder: tab === 'item' ? 'Theo giá vật tư' : tab === 'hour' ? 'Theo đơn giá giờ công' : '' })}
        ${field('Currency', 'currency', f.currency, { options: opts(['VND', 'USD'], f.currency) })}
        ${field('Unit', 'unit', f.unit, { options: unitOpts(f.unit) })}
        ${field('Sales price', 'sales_price', sel ? f.sales_price : '', { num: true, wide: true })}
        ${sel ? ro('Cost amount', fmtMoney(sel.cost_amount), true) : ''}
      </div><div class="btn-row">${closed ? '' : btn(sel ? 'Lưu forecast' : 'Thêm forecast', 'saveF', { cls: 'primary', ico: 'save' })}${sel && !closed ? btn('Xóa', 'delF', { cls: 'danger', ico: 'trash' }) : ''}</div></div>
      <div class="form-section wide"><h3>Forecast lines</h3>${table(['Model', 'Date', 'Activity', 'Category', tab === 'item' ? 'Item number' : tab === 'hour' ? 'Worker' : 'Description', { t: 'Quantity', cls: 'right' }, 'Unit', { t: 'Cost price', cls: 'right' }, { t: 'Cost amount', cls: 'right' }, { t: 'Sales price', cls: 'right' }, 'Currency'],
        list.map((x) => `<tr class="clickable ${sel && x.id === sel.id ? 'selected' : ''}" data-act="pickF" data-id="${x.id}"><td>${h(x.forecast_model)}</td><td>${fmtDate(x.project_date)}</td><td>${h(x.activity_number || '')}</td><td>${h(x.category || '')}</td><td>${h(tab === 'item' ? x.item_number : tab === 'hour' ? (x.worker_name || x.description) : x.description)}</td><td class="right">${fmtNum(x.quantity)}</td><td>${h(x.unit || '')}</td><td class="right">${fmtMoney(x.cost_price)}</td><td class="right">${fmtMoney(x.cost_amount)}</td><td class="right">${fmtMoney(x.sales_price)}</td><td>${h(x.currency)}</td></tr>`)
          .concat(list.length ? [`<tr><td colspan="8" class="right"><b>Tổng</b></td><td class="right"><b>${fmtMoney(list.reduce((s, x) => s + Number(x.cost_amount), 0))}</b></td><td></td><td></td></tr>`] : []))}</div></div>`;
  }
  const titles = { hour: 'Lập kế hoạch chi phí lương (nhân công)', item: 'Item forecasts - chi phí nguyên vật liệu', expense: 'Expense forecasts - chi phí chung', actual: 'Chi phí thực tế phát sinh' };
  ws.innerHTML = `
    ${ribbon([
      { act: 'newF', label: 'New', icon: 'plus', disabled: tab === 'actual' || closed },
      { act: 'delF', label: 'Delete', icon: 'trash', tone: 'red', disabled: !state.sel.forecastId || tab === 'actual' || closed },
      { act: 'fromAssign', label: 'Lương từ phân bổ', icon: 'user-plus', tone: 'gray', disabled: tab !== 'hour' || closed },
      { act: 'gotoBudget', label: 'Forecast balances', icon: 'wallet', tone: 'blue' },
      { act: 'refresh', label: 'Refresh', icon: 'refresh', tone: 'green' },
    ])}
    <div class="panel">
      <div class="panel-head"><h2>${h(titles[tab])}</h2><span class="status blue">Project ID: ${h(project.code)}</span></div>
      <div class="tabs">${[['hour', 'Chi phí lương'], ['item', 'Nguyên vật liệu'], ['expense', 'Chi phí chung'], ['actual', 'Chi phí thực tế']].map(([k, l]) => `<button class="tab ${tab === k ? 'active' : ''}" data-act="tab" data-tab="${k}">${l}</button>`).join('')}</div>
      ${body}
    </div>`;
  const fBody = () => {
    const b = { ...formData($('#fcForm')), ...formData($('#fcPrice')), transaction_type: tab };
    if (!b.category) delete b.category;
    return b;
  };
  bind(ws, {
    tab: (el) => { state.sel.costTab = el.dataset.tab; state.sel.forecastId = null; renderScreen(); },
    refresh: () => renderScreen(),
    gotoBudget: () => { location.hash = 'budget'; },
    newF: () => { state.sel.forecastId = null; renderScreen(); },
    pickF: (el) => { state.sel.forecastId = Number(el.dataset.id); renderScreen(); },
    saveF: () => run(async () => {
      if (state.sel.forecastId) await api('PUT', `/forecasts/${state.sel.forecastId}`, fBody());
      else { const r = await api('POST', `/projects/${state.projectId}/forecasts`, fBody()); state.sel.forecastId = r.id; }
    }, 'Đã lưu forecast'),
    delF: () => run(async () => { await api('DELETE', `/forecasts/${state.sel.forecastId}`); state.sel.forecastId = null; }, 'Đã xóa forecast'),
    fromAssign: () => run(async () => { const r = await api('POST', `/projects/${state.projectId}/forecasts/from-assignments`); toast(`Đã lập ${r.length} dòng chi phí lương từ phân bổ`); }),
    addActual: () => run(() => api('POST', `/projects/${state.projectId}/transactions`, formData($('#acForm'))), 'Đã ghi nhận chi phí'),
  });
}

// ---------------------------------------------------------- 7. Doanh thu
async function renderRevenue(ws) {
  const [list, project] = await Promise.all([api('GET', `/projects/${state.projectId}/forecasts?type=on_account`), api('GET', `/projects/${state.projectId}`)]);
  const sel = list.find((x) => x.id === state.sel.revenueId);
  const f = sel || { project_date: new Date().toISOString().slice(0, 10), forecast_model: '01', currency: 'VND', dim_business_unit: 'TL1', dim_cost_center: 'CC999', dim_department: 'BP03', dim_division: 'BP03.1', dim_location: 'LC.99' };
  const total = list.reduce((s, x) => s + Number(x.sales_price), 0);
  const contract = project.contract_id ? await api('GET', `/contracts/${project.contract_id}`) : null;
  const locked = sel && ['invoiced', 'paid'].includes(sel.invoice_status);
  const closed = project.status === 'closed';
  ws.innerHTML = `
    ${ribbon([
      { act: 'new', label: 'New', icon: 'plus', disabled: closed },
      { act: 'del', label: 'Delete', icon: 'trash', tone: 'red', disabled: !sel || locked || closed },
      { act: 'invoice', label: 'Xuất hóa đơn', icon: 'file-check', tone: 'gray', disabled: !sel || sel.invoice_status !== 'pending' || closed },
      { act: 'paid', label: 'Ghi nhận đã thu', icon: 'dollar', tone: 'blue', disabled: !sel || sel.invoice_status !== 'invoiced' },
    ])}
    <div class="panel">
      <div class="panel-head"><h2>On-account forecasts - doanh thu theo mốc thanh toán</h2><span class="status blue">Forecast model: ${h(f.forecast_model)}</span></div>
      <div class="summary-grid">
        <div class="metric"><span>Giá trị hợp đồng ${contract ? '(' + h(contract.code) + ')' : ''}</span><strong>${contract ? fmtMoney(contract.contract_value) : '—'}</strong></div>
        <div class="metric"><span>Tổng doanh thu theo mốc</span><strong>${fmtMoney(total)}</strong></div>
        <div class="metric"><span>Đã xuất hóa đơn</span><strong>${fmtMoney(project.actual_revenue)}</strong></div>
        <div class="metric"><span>Còn lại chưa lập mốc</span><strong>${contract ? fmtMoney(contract.contract_value - total) : '—'}</strong></div>
      </div>
      <div class="split">
        <div class="form-section"><h3>Mốc doanh thu</h3>${table(['Forecast model', 'Project date', 'Project ID', 'Description', 'Sales currency', { t: 'Sales price', cls: 'right' }, 'Hóa đơn'],
          list.map((x) => `<tr class="clickable ${sel && x.id === sel.id ? 'selected' : ''}" data-act="pick" data-id="${x.id}"><td>${h(x.forecast_model)}</td><td>${fmtDate(x.project_date)}</td><td>${h(x.project_code)}</td><td>${h(x.description)}</td><td>${h(x.currency)}</td><td class="right">${fmtMoney(x.sales_price)}</td><td>${pill(x.invoice_status)}</td></tr>`))}</div>
        <div class="form-section" id="rvForm"><h3>${sel ? 'Mốc ' + h(sel.description) : 'Mốc mới'} · Financial dimensions</h3><div class="grid-2">
          ${field('Project date', 'project_date', f.project_date, { type: 'date', readonly: locked })}
          ${field('Description', 'description', f.description, { placeholder: 'VD: TT lần 1', readonly: locked })}
          ${field('BusinessUnit', 'dim_business_unit', f.dim_business_unit, { options: dimOpts('BusinessUnit', f.dim_business_unit) })}
          ${field('CostCenter', 'dim_cost_center', f.dim_cost_center, { options: dimOpts('CostCenter', f.dim_cost_center) })}
          ${field('Department', 'dim_department', f.dim_department, { options: dimOpts('Department', f.dim_department) })}
          ${field('Division', 'dim_division', f.dim_division, { options: dimOpts('Division', f.dim_division) })}
          ${field('Location', 'dim_location', f.dim_location, { options: dimOpts('Location', f.dim_location) })}
          ${ro('Project', `${project.code} - ${project.name}`)}
          ${field('Sales price', 'sales_price', sel ? f.sales_price : '', { num: true, wide: true, readonly: locked })}
        </div><div class="btn-row">${locked || closed ? '' : btn('Lưu doanh thu', 'save', { cls: 'primary', ico: 'save' })}</div></div>
      </div>
    </div>`;
  bind(ws, {
    new: () => { state.sel.revenueId = null; renderScreen(); },
    pick: (el) => { state.sel.revenueId = Number(el.dataset.id); renderScreen(); },
    save: () => run(async () => {
      const b = { ...formData($('#rvForm')), transaction_type: 'on_account' };
      if (sel) await api('PUT', `/forecasts/${sel.id}`, b);
      else { const r = await api('POST', `/projects/${state.projectId}/forecasts`, b); state.sel.revenueId = r.id; }
    }, 'Đã lưu mốc doanh thu'),
    del: () => run(async () => { await api('DELETE', `/forecasts/${sel.id}`); state.sel.revenueId = null; }, 'Đã xóa'),
    invoice: () => openModal('Xuất hóa đơn theo mốc', `<p>Xuất hóa đơn <b>${h(sel.description)}</b> giá trị <b>${fmtMoney(sel.sales_price)}</b> và ghi nhận doanh thu.</p>${field('Ngày hóa đơn', 'invoice_date', new Date().toISOString().slice(0, 10), { type: 'date' })}`,
      [{ label: 'Xuất hóa đơn', cls: 'primary', onClick: (m) => modalRun(() => api('POST', `/forecasts/${sel.id}/invoice`, formData(m)), 'Đã xuất hóa đơn') }]),
    paid: () => run(() => api('POST', `/forecasts/${sel.id}/paid`), 'Đã ghi nhận thanh toán'),
  });
}

// ---------------------------------------------------------- 8. Ngân sách
async function renderBudget(ws) {
  const project = currentProject();
  let b = null;
  try { b = await api('GET', `/projects/${state.projectId}/budget`); } catch { b = null; }
  if (!b) {
    ws.innerHTML = `${ribbon([{ act: 'create', label: 'Import từ dự báo', icon: 'upload', tone: 'gray' }])}
      <div class="panel"><div class="panel-head"><h2>${h(project.code)} : ${h(project.name)}</h2>${pill('draft', 'Chưa lập ngân sách')}</div>
      <div class="form-layout"><div class="form-section" id="bNew"><h3>Lập ngân sách dự án</h3><div class="grid-3">
        ${field('Description', 'description', 'Ngân sách dự án', { wide: true })}
        ${field('Original budget (forecast model)', 'original_model', '01', { options: opts(M('forecast-models').map((m) => ({ value: m.code, label: `${m.code} - ${m.name}` })), '01') })}
        ${field('Remaining budget', 'remaining_model', '02', { options: opts(M('forecast-models').map((m) => ({ value: m.code, label: `${m.code} - ${m.name}` })), '02') })}
      </div><div class="btn-row">${btn('Tạo ngân sách từ dự báo', 'create', { cls: 'primary', ico: 'upload' })}</div></div>
      <aside class="side-card"><h3>Hướng dẫn</h3><p class="muted" style="margin:0">Ngân sách được tổng hợp từ các dự báo chi phí (lương, vật tư, chi phí chung) và doanh thu theo mốc của mô hình dự báo đã chọn. Có thể chỉnh sửa thủ công trước khi trình duyệt.</p></aside></div></div>`;
    bind(ws, { create: () => run(() => api('POST', `/projects/${state.projectId}/budget`, formData($('#bNew') || ws)), 'Đã tạo ngân sách') });
    return;
  }
  const editable = ['draft', 'rejected'].includes(b.status);
  const la = b.latest_action;
  ws.innerHTML = `
    ${ribbon([
      { act: 'import', label: 'Import', icon: 'upload', tone: 'gray', disabled: !editable },
      { act: 'refresh', label: 'View approved allocation', icon: 'check', tone: 'green' },
      { act: 'gotoRev', label: 'New revision', icon: 'plus', tone: 'blue', disabled: b.status !== 'approved' },
      { act: 'gotoCost', label: 'Expense forecasts', icon: 'wallet', tone: 'red' },
    ])}
    <div class="panel">
      <div class="message">Duyệt ngân sách dự án ${la ? `[Latest action taken: ${h(fmtDateTime(la.created_at))} User: ${h(la.username || 'Hệ thống')} · ${h(la.action)}]` : ''}</div>
      <div class="panel-head"><h2>${h(b.project_code)} : ${h(b.project_name)}</h2>${pill(b.status)}</div>
      <div class="summary-grid">
        <div class="metric"><span>Original budget</span><strong>${fmtMoney(b.totals.original)}</strong></div>
        <div class="metric"><span>Approved revisions</span><strong>${fmtMoney(b.totals.approved_revisions)}</strong></div>
        <div class="metric"><span>Total budget / Actual</span><strong>${fmtMoney(b.totals.total_budget)}</strong><span>Thực tế ${fmtMoney(b.totals.actual)}</span></div>
        <div class="metric"><span>Remaining budget</span><strong style="color:${b.totals.remaining < 0 ? 'var(--red)' : 'var(--green)'}">${fmtMoney(b.totals.remaining)}</strong></div>
      </div>
      <div class="form-layout">
        <div class="form-section"><h3>Budget information</h3><div class="grid-3">${ro('Project budget ID', b.code)}${ro('Description', b.description || '')}${ro('Workflow status', LABELS.status[b.status])}</div></div>
        <div class="form-section"><h3>Forecast models</h3><div class="grid-2">${ro('Original budget', b.original_model)}${ro('Remaining budget', b.remaining_model || '')}</div>
          <div class="btn-row">
            ${editable ? btn('Lưu dòng ngân sách', 'saveLines', { ico: 'save' }) + btn('Gửi duyệt', 'submit', { cls: 'primary', ico: 'send' }) : ''}
            ${b.status === 'submitted' && can('approver') ? btn('Duyệt ngân sách', 'approve', { cls: 'success', ico: 'check' }) + btn('Từ chối', 'reject', { cls: 'danger' }) : ''}
          </div></div>
        <div class="form-section wide"><h3>Costs & revenue</h3>
          ${table(['Activity', 'Project', 'Transaction type', 'Category', { t: 'Original budget', cls: 'right' }, { t: 'Approved revisions', cls: 'right' }, { t: 'Unapproved revisions', cls: 'right' }, { t: 'Total budget', cls: 'right' }, { t: 'Actual', cls: 'right' }, { t: 'Remaining', cls: 'right' }],
            b.lines.map((l, i) => `<tr data-line="${i}"><td>${h(l.activity_number || '')}</td><td>${h(b.project_code)}</td><td>${h(LABELS.ttype[l.transaction_type])}</td><td>${h(l.category || '')}</td><td class="right">${editable ? `<input class="right" data-type="number" name="original_amount" value="${fmtMoney(l.original_amount)}">` : fmtMoney(l.original_amount)}</td><td class="right">${fmtMoney(l.approved_revisions)}</td><td class="right">${fmtMoney(l.unapproved_revisions)}</td><td class="right">${fmtMoney(l.total_budget)}</td><td class="right">${fmtMoney(l.actual_amount)}</td><td class="right" style="color:${l.total_budget - l.actual_amount < 0 ? 'var(--red)' : 'inherit'}">${fmtMoney(l.total_budget - l.actual_amount)}</td></tr>`),
            'Chưa có dòng ngân sách – hãy lập dự báo rồi bấm Import')}
        </div>
      </div>
      ${historyBlock(b.history)}
    </div>`;
  bind(ws, {
    refresh: () => renderScreen(),
    gotoRev: () => { location.hash = 'revision'; },
    gotoCost: () => { location.hash = 'cost'; },
    import: () => run(() => api('POST', `/budgets/${b.id}/import`, {}), 'Đã import lại từ dự báo'),
    saveLines: () => run(() => api('PUT', `/budgets/${b.id}/lines`, { lines: $$('tr[data-line]', ws).map((tr) => {
      const l = b.lines[Number(tr.dataset.line)];
      return { transaction_type: l.transaction_type, category: l.category, task_id: l.task_id, original_amount: Number($('input', tr).value.replace(/,/g, '')) };
    }) }), 'Đã lưu ngân sách'),
    submit: () => run(() => api('POST', `/budgets/${b.id}/submit`, {}), 'Đã gửi duyệt ngân sách'),
    approve: () => run(() => api('POST', `/budgets/${b.id}/approve`, {}), 'Đã duyệt ngân sách'),
    reject: () => openModal('Từ chối ngân sách', field('Lý do', 'comment', '', { type: 'textarea' }), [{ label: 'Từ chối', cls: 'danger', onClick: (m) => modalRun(() => api('POST', `/budgets/${b.id}/reject`, formData(m)), 'Đã từ chối') }]),
  });
}

// ------------------------------------------------------ 9. Điều chỉnh ngân sách
async function renderRevision(ws) {
  let b;
  try { b = await api('GET', `/projects/${state.projectId}/budget`); } catch { b = null; }
  if (!b || b.status !== 'approved') {
    ws.innerHTML = `<div class="panel" style="border-top:1px solid var(--line)"><div class="empty">Dự án chưa có ngân sách được duyệt. Hãy lập và duyệt ngân sách trước khi điều chỉnh.</div></div>`;
    return;
  }
  const revId = state.sel.revisionId === 'new' ? null : (state.sel.revisionId ?? b.revisions[0]?.id ?? null);
  const rev = revId ? await api('GET', `/revisions/${revId}`) : null;
  const editable = !rev || rev.status === 'created';
  // Dòng hiển thị: tất cả dòng ngân sách + dòng điều chỉnh mới (nếu có)
  const rows = b.lines.map((l) => {
    const rl = rev?.lines.find((x) => x.transaction_type === l.transaction_type && (x.category || '') === (l.category || '') && (x.task_id || 0) === (l.task_id || 0));
    return { transaction_type: l.transaction_type, category: l.category, task_id: l.task_id, previous: rl ? Number(rl.previous_amount) : Number(l.total_budget), amount: rl ? Number(rl.revision_amount) : 0 };
  });
  for (const rl of rev?.lines || []) if (!rows.some((r) => r.transaction_type === rl.transaction_type && (r.category || '') === (rl.category || ''))) rows.push({ transaction_type: rl.transaction_type, category: rl.category, task_id: rl.task_id, previous: Number(rl.previous_amount), amount: Number(rl.revision_amount) });
  const totals = rev?.totals || { previous_approved: 0, revision: 0, new_total: 0 };
  const today = new Date().toISOString().slice(0, 10);
  ws.innerHTML = `
    ${ribbon([
      { act: 'new', label: 'New revision', icon: 'plus', disabled: b.revisions.some((r) => ['created', 'submitted'].includes(r.status)) },
      { act: 'save', label: 'Lưu điều chỉnh', icon: 'save', tone: 'green', disabled: !editable },
      { act: 'delete', label: 'Delete', icon: 'trash', tone: 'red', disabled: !rev || rev.status !== 'created' },
      { act: 'gotoBudget', label: 'Project budget balances', icon: 'chart', tone: 'blue' },
    ])}
    <div class="panel">
      <div class="message">Duyệt ngân sách điều chỉnh ${rev ? '· ' + h(rev.code) : '(mới)'}</div>
      <div class="panel-head"><h2>${h(b.project_code)} : ${h(b.project_name)}</h2>
        <div>${rev?.status === 'created' ? btn('Submit', 'submit', { cls: 'primary', ico: 'send' }) : ''}
        ${rev?.status === 'submitted' && can('approver') ? btn('Duyệt', 'approve', { cls: 'success', ico: 'check' }) + ' ' + btn('Từ chối', 'reject', { cls: 'danger' }) : ''}</div></div>
      <div class="summary-grid">
        <div class="metric"><span>Total previous approved budget</span><strong>${fmtMoney(totals.previous_approved)}</strong></div>
        <div class="metric"><span>Total budget revision</span><strong>${fmtMoney(totals.revision)}</strong></div>
        <div class="metric"><span>New total budget</span><strong>${fmtMoney(totals.new_total)}</strong></div>
        <div class="metric"><span>Revision workflow status</span><strong>${h(rev ? LABELS.status[rev.status] : 'Mới')}</strong></div>
      </div>
      <div class="form-layout" id="rvH">
        <div class="form-section"><h3>General</h3><div class="grid-3">
          ${ro('Revision ID', rev?.code || '(tự sinh)')}
          ${field('Revision date', 'revision_date', rev?.revision_date || today, { type: 'date', readonly: !editable })}
          ${field('Requested date', 'requested_date', rev?.requested_date || today, { type: 'date', readonly: !editable })}
          ${field('Description', 'description', rev?.description, { wide: true, placeholder: 'Lý do điều chỉnh ngân sách', readonly: !editable })}
        </div></div>
        <div class="form-section"><h3>Requester</h3><div class="grid-2">
          ${field('Type', 'requester_type', rev?.requester_type || 'internal', { options: opts([{ value: 'customer', label: 'Customer' }, { value: 'internal', label: 'Internal' }], rev?.requester_type || 'internal'), readonly: !editable })}
          ${field('Requested by', 'requested_by', rev?.requested_by || state.user.username, { readonly: !editable })}
          ${field('Comment', 'comment', rev?.comment, { type: 'textarea', wide: true, readonly: !editable })}
        </div></div>
        <div class="form-section wide"><h3>Costs</h3>
          ${table(['Project', 'Activity', 'Transaction type', 'Category', { t: 'Previous approved budget', cls: 'right' }, { t: 'Revision amount', cls: 'right' }, { t: 'New budget', cls: 'right' }],
            rows.map((r, i) => `<tr data-row="${i}"><td>${h(b.project_code)}</td><td></td><td>${h(LABELS.ttype[r.transaction_type])}</td><td>${h(r.category || '')}</td><td class="right">${fmtMoney(r.previous)}</td><td class="right">${editable ? `<input class="right" value="${r.amount ? fmtMoney(r.amount) : ''}" placeholder="0">` : fmtMoney(r.amount)}</td><td class="right">${fmtMoney(r.previous + r.amount)}</td></tr>`)
              .concat(editable ? [`<tr id="rvNew"><td>${h(b.project_code)}</td><td></td><td><select name="transaction_type">${opts(['hour', 'item', 'expense'].map((x) => ({ value: x, label: LABELS.ttype[x] })), 'expense')}</select></td><td><select name="category">${categoryOpts('', null, '(dòng mới)')}</select></td><td class="right">0.00</td><td><input class="right" name="revision_amount" placeholder="0"></td><td class="muted">Dòng ngân sách mới</td></tr>`] : []))}
        </div>
      </div>
      <div style="padding:0 16px 16px"><h3 style="font-size:14px">Các lần điều chỉnh</h3>${table(['Revision ID', 'Revision date', 'Description', { t: 'Total revision', cls: 'right' }, 'Status'],
        b.revisions.map((r) => `<tr class="clickable ${rev && r.id === rev.id ? 'selected' : ''}" data-act="pick" data-id="${r.id}"><td>${h(r.code)}</td><td>${fmtDate(r.revision_date)}</td><td>${h(r.description || '')}</td><td class="right">${fmtMoney(r.total_revision)}</td><td>${pill(r.status)}</td></tr>`))}</div>
      ${historyBlock(rev?.history)}
    </div>`;
  const collect = () => {
    const lines = $$('tr[data-row]', ws).map((tr) => ({ ...rows[Number(tr.dataset.row)], v: Number(($('input', tr)?.value || '0').replace(/,/g, '')) }))
      .filter((r) => r.v).map((r) => ({ transaction_type: r.transaction_type, category: r.category, task_id: r.task_id, revision_amount: r.v }));
    const nw = formData($('#rvNew'));
    if (nw.category && nw.revision_amount) lines.push({ transaction_type: nw.transaction_type, category: nw.category, revision_amount: Number(String(nw.revision_amount).replace(/,/g, '')) });
    const head = {};
    for (const el of $$('#rvH [name]', ws)) if (!el.closest('#rvNew') && el.value) head[el.name] = el.value;
    return { ...head, lines };
  };
  bind(ws, {
    new: () => { state.sel.revisionId = 'new'; renderScreen(); },
    pick: (el) => { state.sel.revisionId = Number(el.dataset.id); renderScreen(); },
    gotoBudget: () => { location.hash = 'budget'; },
    save: () => run(async () => {
      const body = collect();
      if (rev) await api('PUT', `/revisions/${rev.id}`, body);
      else { const r = await api('POST', `/budgets/${b.id}/revisions`, body); state.sel.revisionId = r.id; }
    }, 'Đã lưu điều chỉnh ngân sách'),
    delete: () => run(async () => { await api('DELETE', `/revisions/${rev.id}`); state.sel.revisionId = null; }, 'Đã xóa điều chỉnh'),
    submit: () => openModal('Duyệt ngân sách điều chỉnh - Submit', field('Comment', 'comment', 'Duyệt ngân sách điều chỉnh', { type: 'textarea' }),
      [{ label: 'Submit', cls: 'primary', onClick: (m) => modalRun(() => api('POST', `/revisions/${rev.id}/submit`, formData(m)), 'Đã submit điều chỉnh') }]),
    approve: () => run(() => api('POST', `/revisions/${rev.id}/approve`, {}), 'Đã duyệt điều chỉnh ngân sách'),
    reject: () => openModal('Từ chối điều chỉnh', field('Lý do', 'comment', '', { type: 'textarea' }), [{ label: 'Từ chối', cls: 'danger', onClick: (m) => modalRun(() => api('POST', `/revisions/${rev.id}/reject`, formData(m)), 'Đã từ chối') }]),
  });
}

// ---------------------------------------------------------- 10. Báo cáo
async function renderReports(ws) {
  const scope = state.sel.reportScope ?? 'all';
  const pid = scope === 'project' && state.projectId ? state.projectId : null;
  const d = await api('GET', `/reports/dashboard${pid ? '?project_id=' + pid : ''}`);
  const maxOf = (arr, keys) => Math.max(1, ...arr.flatMap((x) => keys.map((k) => Math.abs(Number(x[k]) || 0))));
  const rec = d.cost_recognition.slice(-6);
  const mRec = maxOf(rec, ['cost', 'revenue']);
  const cash = d.cash_position.slice(-6);
  const mCash = maxOf(cash, ['cumulative']);
  const pct = d.kpi.percent_complete;
  ws.innerHTML = `
    ${ribbon([
      { act: 'scopeAll', label: 'Dashboard', icon: 'chart', tone: 'blue' },
      { act: 'refresh', label: 'Refresh BI', icon: 'refresh', tone: 'green' },
      { act: 'export', label: 'Export report', icon: 'upload' },
      { act: 'print', label: 'Print', icon: 'print', tone: 'gray' },
    ])}
    <div class="panel">
      <div class="panel-head"><h2>Hệ thống báo cáo phục vụ lãnh đạo</h2>
        <label class="project-picker">Phạm vi <select data-act="scope">${opts([{ value: 'all', label: 'Toàn bộ dự án' }, { value: 'project', label: 'Dự án đang chọn' }], scope)}</select></label></div>
      <div class="summary-grid">
        <div class="metric"><span>Số dự án</span><strong>${d.kpi.projects}</strong></div>
        <div class="metric"><span>Task hoàn thành</span><strong>${d.kpi.completed_tasks}/${d.kpi.tasks}</strong></div>
        <div class="metric"><span>Task chậm / quá hạn</span><strong style="color:var(--red)">${d.kpi.delayed_tasks} / ${d.kpi.overdue_tasks}</strong></div>
        <div class="metric"><span>Cảnh báo</span><strong style="color:var(--amber)">${d.alerts.length}</strong></div>
      </div>
      <div class="report-grid">
        <div class="report-card"><h3>Project Cost Recognition</h3><div class="bars">${rec.map((m) => `<span title="${h(m.month)} chi phí ${fmtMoney(m.cost)}" style="height:${(m.cost / mRec) * 90 + 2}px;width:18px"><b>${fmtShort(m.cost)}</b></span><span title="${h(m.month)} doanh thu ${fmtMoney(m.revenue)}" style="height:${(m.revenue / mRec) * 90 + 2}px;width:18px;background:#16833a"></span>`).join('<i style="width:6px"></i>') || '<span class="muted">Chưa có dữ liệu</span>'}</div>
          <div class="legend">${rec.map((m) => h(m.month)).join(' · ')}</div><div class="legend"><span><i style="background:var(--blue)"></i>Chi phí</span><span><i style="background:#16833a"></i>Doanh thu</span></div></div>
        <div class="report-card"><h3>Cash Position</h3><div class="bars">${cash.map((m) => `<span title="${h(m.month)}: ${fmtMoney(m.cumulative)}" style="height:${(Math.abs(m.cumulative) / mCash) * 90 + 2}px;background:${m.cumulative >= 0 ? '#16833a' : '#db4237'}"><b>${fmtShort(m.cumulative)}</b></span>`).join('') || '<span class="muted">Chưa có dữ liệu</span>'}</div><div class="legend">${cash.map((m) => h(m.month)).join(' · ')} (lũy kế thu - chi)</div></div>
        <div class="report-card"><h3>KPI tiến độ</h3><div class="gauge" style="--angle:${pct * 1.8}deg"></div><div class="center"><strong>${fmtNum(pct)}%</strong> hoàn thành kế hoạch</div></div>
        <div class="report-card"><h3>Phân tích chi phí</h3><table style="min-width:0"><tbody><tr><th>Nhóm</th><th>Budget</th><th>Actual</th><th>%</th></tr>${d.cost_analysis.map((x) => `<tr><td>${h(LABELS.ttype[x.transaction_type])}</td><td>${fmtShort(x.budget)}</td><td>${fmtShort(x.actual)}</td><td style="color:${x.used_pct > 100 ? 'var(--red)' : 'inherit'}">${fmtNum(x.used_pct)}</td></tr>`).join('')}</tbody></table></div>
        <div class="report-card"><h3>Tổng hợp hóa đơn</h3><table style="min-width:0"><tbody><tr><th>Mốc</th><th>Giá trị</th><th>TT</th></tr>${d.invoices.slice(0, 6).map((x) => `<tr><td title="${h(x.project_code)}">${h(x.description)}</td><td>${fmtShort(x.sales_price)}</td><td>${h(LABELS.status[x.invoice_status])}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">Chưa có</td></tr>'}</tbody></table></div>
        <div class="report-card"><h3>Cảnh báo</h3>${d.alerts.map((a) => `<p class="alert-line"><span class="status ${a.level}">${h({ budget: 'Ngân sách', quality: 'Chất lượng', cost: 'Chi phí', schedule: 'Tiến độ', quotation: 'Đấu thầu' }[a.type])}</span> ${h(a.message)}</p>`).join('') || '<p class="muted">Không có cảnh báo</p>'}</div>
      </div>
      <div style="padding:0 16px 16px"><h3 style="font-size:15px">Phân tích hiệu quả dự án</h3>${table(['Project ID', { t: 'Project name', style: 'width:24%' }, 'Status', { t: '% hoàn thành', cls: 'right' }, { t: 'Ngân sách', cls: 'right' }, { t: 'Chi phí TT', cls: 'right' }, { t: 'Chênh lệch', cls: 'right' }, { t: 'Doanh thu', cls: 'right' }, { t: 'Lãi gộp', cls: 'right' }],
        d.projects.map((p) => `<tr><td>${h(p.code)}</td><td>${h(p.name)}</td><td>${pill(p.status)}</td><td class="right">${fmtNum(p.percent_complete)}%</td><td class="right">${fmtMoney(p.budget)}</td><td class="right">${fmtMoney(p.actual_cost)}</td><td class="right" style="color:${p.variance < 0 ? 'var(--red)' : 'inherit'}">${fmtMoney(p.variance)}</td><td class="right">${fmtMoney(p.revenue)}</td><td class="right">${fmtMoney(p.margin)}</td></tr>`))}</div>
    </div>`;
  bind(ws, {
    scope: (el) => { state.sel.reportScope = el.value; renderScreen(); },
    scopeAll: () => { state.sel.reportScope = 'all'; renderScreen(); },
    refresh: () => renderScreen(),
    print: () => window.print(),
    export: async () => {
      try {
        const res = await fetch(`/api/reports/cost-analysis.csv${pid ? '?project_id=' + pid : ''}`, { headers: { authorization: `Bearer ${state.token}` } });
        if (!res.ok) throw new Error('Không xuất được báo cáo');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(await res.blob());
        a.download = 'bao-cao-du-an.csv';
        a.click();
        toast('Đã xuất báo cáo CSV');
      } catch (e) { toast(e.message, 'error'); }
    },
  });
}

// ------------------------------------------------------------------ boot
async function boot() {
  if (!state.token) return renderLogin();
  try {
    state.user = await api('GET', '/auth/me');
    await loadMaster();
  } catch { return renderLogin(); }
  renderShell();
  await renderScreen();
}
boot();
