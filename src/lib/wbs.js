// Các hàm thuần (pure) xử lý cấu trúc WBS — dễ kiểm thử đơn vị.
import { parseDate, workdaysBetween } from './workdays.js';

/**
 * Sắp xếp và đánh lại mã WBS theo cây cha-con.
 * @param {Array<{id:number,parent_id:number|null,sort_order:number}>} tasks
 * @returns {Map<number,{wbs_code:string,sort_order:number,level:number}>}
 */
export function computeWbsCodes(tasks) {
  const children = new Map();
  for (const t of tasks) {
    const key = t.parent_id ?? 0;
    if (!children.has(key)) children.set(key, []);
    children.get(key).push(t);
  }
  for (const list of children.values()) list.sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
  const result = new Map();
  let order = 0;
  const walk = (parentKey, prefix, level) => {
    const list = children.get(parentKey) || [];
    list.forEach((t, i) => {
      const code = prefix ? `${prefix}.${i + 1}` : String(i + 1);
      result.set(t.id, { wbs_code: code, sort_order: ++order, level });
      walk(t.id, code, level + 1);
    });
  };
  walk(0, '', 0);
  return result;
}

/** Kiểm tra thêm cạnh (task phụ thuộc predecessor) có tạo vòng lặp không. */
export function wouldCreateCycle(edges, taskId, predecessorId) {
  // edges: [{task_id, predecessor_id}] — task_id phụ thuộc predecessor_id
  if (taskId === predecessorId) return true;
  // Có vòng nếu từ predecessorId đi ngược theo predecessor gặp được taskId
  const preds = new Map();
  for (const e of edges) {
    if (!preds.has(e.task_id)) preds.set(e.task_id, []);
    preds.get(e.task_id).push(e.predecessor_id);
  }
  const stack = [predecessorId];
  const seen = new Set();
  while (stack.length) {
    const cur = stack.pop();
    if (cur === taskId) return true;
    if (seen.has(cur)) continue;
    seen.add(cur);
    for (const p of preds.get(cur) || []) stack.push(p);
  }
  return false;
}

/** Tập id hậu duệ của một task. */
export function descendantIds(tasks, id) {
  const out = new Set();
  const stack = [id];
  while (stack.length) {
    const cur = stack.pop();
    for (const t of tasks) if (t.parent_id === cur && !out.has(t.id)) { out.add(t.id); stack.push(t.id); }
  }
  return out;
}

/**
 * Lỗi lập lịch (scheduling errors): task bắt đầu trước khi predecessor kết thúc (FS),
 * task con nằm ngoài khoảng thời gian của dự án.
 */
export function schedulingErrors(tasks, deps, project) {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const errors = [];
  for (const d of deps) {
    const t = byId.get(d.task_id);
    const p = byId.get(d.predecessor_id);
    if (!t || !p) continue;
    const type = d.dep_type || 'FS';
    if (type === 'FS' && parseDate(t.start_date) <= parseDate(p.finish_date)) {
      errors.push({ task_id: t.id, wbs_code: t.wbs_code, type: 'PREDECESSOR',
        message: `Task ${t.wbs_code} bắt đầu ${t.start_date} trước khi task ${p.wbs_code} kết thúc ${p.finish_date}` });
    }
    if (type === 'SS' && parseDate(t.start_date) < parseDate(p.start_date)) {
      errors.push({ task_id: t.id, wbs_code: t.wbs_code, type: 'PREDECESSOR',
        message: `Task ${t.wbs_code} bắt đầu trước task ${p.wbs_code} (SS)` });
    }
  }
  if (project) {
    for (const t of tasks) {
      if (parseDate(t.start_date) < parseDate(project.start_date)) {
        errors.push({ task_id: t.id, wbs_code: t.wbs_code, type: 'PROJECT_RANGE',
          message: `Task ${t.wbs_code} bắt đầu trước ngày bắt đầu dự án ${project.start_date}` });
      }
      if (project.end_date && parseDate(t.finish_date) > parseDate(project.end_date)) {
        errors.push({ task_id: t.id, wbs_code: t.wbs_code, type: 'PROJECT_RANGE',
          message: `Task ${t.wbs_code} kết thúc sau ngày kết thúc dự án ${project.end_date}` });
      }
    }
  }
  return errors;
}

/**
 * Tổng hợp (roll-up) task cha từ task con:
 * start = min, finish = max, effort = tổng, duration = ngày công của khoảng,
 * % hoàn thành = bình quân gia quyền theo effort, trạng thái suy ra từ con.
 * Trả về Map id -> giá trị mới cho các task cha.
 */
export function rollup(tasks) {
  const byParent = new Map();
  for (const t of tasks) {
    if (t.parent_id == null) continue;
    if (!byParent.has(t.parent_id)) byParent.set(t.parent_id, []);
    byParent.get(t.parent_id).push(t);
  }
  const cache = new Map();
  const calc = (t) => {
    if (cache.has(t.id)) return cache.get(t.id);
    const kids = byParent.get(t.id);
    let v;
    if (!kids || !kids.length) {
      v = { start_date: t.start_date, finish_date: t.finish_date, effort_hours: Number(t.effort_hours),
            percent_complete: Number(t.percent_complete), remaining_effort: Number(t.remaining_effort),
            status: t.status, leaf: true };
    } else {
      const vals = kids.map(calc);
      const start = vals.map((x) => x.start_date).sort()[0];
      const finish = vals.map((x) => x.finish_date).sort().at(-1);
      const effort = vals.reduce((s, x) => s + x.effort_hours, 0);
      const remaining = vals.reduce((s, x) => s + x.remaining_effort, 0);
      const pct = effort > 0
        ? vals.reduce((s, x) => s + x.percent_complete * x.effort_hours, 0) / effort
        : vals.reduce((s, x) => s + x.percent_complete, 0) / vals.length;
      let status = 'in_process';
      if (vals.every((x) => x.status === 'completed')) status = 'completed';
      else if (vals.every((x) => x.status === 'not_started')) status = 'not_started';
      else if (vals.some((x) => x.status === 'delayed')) status = 'delayed';
      v = { start_date: start, finish_date: finish, effort_hours: round2(effort),
            duration_days: workdaysBetween(start, finish), percent_complete: status === 'completed' ? 100 : Math.min(99.99, round2(pct)),
            remaining_effort: round2(remaining), status, leaf: false };
      if (status !== 'completed' && v.percent_complete === 100) v.percent_complete = 99.99;
      if (status === 'not_started') v.percent_complete = 0;
    }
    cache.set(t.id, v);
    return v;
  };
  const out = new Map();
  for (const t of tasks) {
    const v = calc(t);
    if (!v.leaf) out.set(t.id, v);
  }
  return out;
}

/** % hoàn thành toàn dự án = bình quân gia quyền theo effort trên các task lá. */
export function projectPercentComplete(tasks) {
  const parents = new Set(tasks.filter((t) => t.parent_id != null).map((t) => t.parent_id));
  const leaves = tasks.filter((t) => !parents.has(t.id));
  const effort = leaves.reduce((s, t) => s + Number(t.effort_hours), 0);
  if (!leaves.length) return 0;
  if (effort === 0) return round2(leaves.reduce((s, t) => s + Number(t.percent_complete), 0) / leaves.length);
  return round2(leaves.reduce((s, t) => s + Number(t.percent_complete) * Number(t.effort_hours), 0) / effort);
}

export function round2(n) {
  return Math.round(Number(n) * 100) / 100;
}
