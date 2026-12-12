import { describe, it, expect } from 'vitest';
import { computeWbsCodes, wouldCreateCycle, rollup, schedulingErrors, projectPercentComplete, descendantIds } from '../../src/lib/wbs.js';

const T = (id, parent_id, sort_order, extra = {}) => ({ id, parent_id, sort_order, wbs_code: '', start_date: '2015-07-01', finish_date: '2015-07-01',
  effort_hours: 0, percent_complete: 0, remaining_effort: 0, status: 'not_started', ...extra });

describe('Cấu trúc WBS', () => {
  it('UT-WBS-01 | Đánh mã WBS phân cấp 1, 2, 2.1, 2.2 theo thứ tự', () => {
    const codes = computeWbsCodes([T(1, null, 1), T(2, null, 2), T(3, 2, 3), T(4, 2, 4)]);
    expect([1, 2, 3, 4].map((i) => codes.get(i).wbs_code)).toEqual(['1', '2', '2.1', '2.2']);
    expect(codes.get(3).level).toBe(1);
  });
  it('UT-WBS-02 | Đánh lại mã khi thứ tự thay đổi (sort_order thập phân)', () => {
    const codes = computeWbsCodes([T(1, null, 2), T(2, null, 1), T(3, 1, 1.5)]);
    expect(codes.get(2).wbs_code).toBe('1');
    expect(codes.get(1).wbs_code).toBe('2');
    expect(codes.get(3).wbs_code).toBe('2.1');
  });
  it('UT-WBS-03 | Phát hiện vòng lặp phụ thuộc A→B→C→A', () => {
    const edges = [{ task_id: 2, predecessor_id: 1 }, { task_id: 3, predecessor_id: 2 }];
    expect(wouldCreateCycle(edges, 1, 3)).toBe(true);
    expect(wouldCreateCycle(edges, 3, 1)).toBe(false);
    expect(wouldCreateCycle(edges, 1, 1)).toBe(true);
  });
  it('UT-WBS-04 | Roll-up task cha: start=min, finish=max, effort=tổng, duration=ngày công (prototype 320h/27 ngày)', () => {
    const tasks = [
      T(2, null, 1),
      T(3, 2, 2, { start_date: '2015-07-01', finish_date: '2015-07-15', effort_hours: 104 }),
      T(4, 2, 3, { start_date: '2015-07-01', finish_date: '2015-07-31', effort_hours: 216 }),
    ];
    const r = rollup(tasks).get(2);
    expect(r).toMatchObject({ start_date: '2015-07-01', finish_date: '2015-07-31', effort_hours: 320, duration_days: 27 });
  });
  it('UT-WBS-05 | Roll-up % hoàn thành theo bình quân gia quyền effort và trạng thái', () => {
    const tasks = [
      T(1, null, 1),
      T(2, 1, 2, { effort_hours: 100, percent_complete: 100, status: 'completed' }),
      T(3, 1, 3, { effort_hours: 300, percent_complete: 20, status: 'delayed' }),
    ];
    const r = rollup(tasks).get(1);
    expect(r.percent_complete).toBe(40);
    expect(r.status).toBe('delayed');
  });
  it('UT-WBS-06 | Task cha hoàn thành khi mọi task con hoàn thành (100%)', () => {
    const tasks = [T(1, null, 1), T(2, 1, 2, { effort_hours: 10, percent_complete: 100, status: 'completed' })];
    expect(rollup(tasks).get(1)).toMatchObject({ status: 'completed', percent_complete: 100 });
  });
  it('UT-WBS-07 | Lỗi lập lịch: task bắt đầu trước khi predecessor kết thúc (FS)', () => {
    const tasks = [
      { id: 1, wbs_code: '1', start_date: '2015-06-23', finish_date: '2015-06-30' },
      { id: 2, wbs_code: '2.1', start_date: '2015-07-01', finish_date: '2015-07-15' },
      { id: 3, wbs_code: '2.2', start_date: '2015-07-01', finish_date: '2015-07-31' },
    ];
    const errs = schedulingErrors(tasks, [{ task_id: 2, predecessor_id: 1 }, { task_id: 3, predecessor_id: 2 }], null);
    expect(errs).toHaveLength(1);
    expect(errs[0].wbs_code).toBe('2.2');
  });
  it('UT-WBS-08 | Lỗi lập lịch: task nằm ngoài thời gian dự án', () => {
    const errs = schedulingErrors([{ id: 1, wbs_code: '1', start_date: '2026-01-01', finish_date: '2027-02-01' }], [],
      { start_date: '2026-02-01', end_date: '2026-12-31' });
    expect(errs.map((e) => e.type)).toEqual(['PROJECT_RANGE', 'PROJECT_RANGE']);
  });
  it('UT-WBS-09 | % hoàn thành dự án chỉ tính trên task lá', () => {
    const tasks = [
      { id: 1, parent_id: null, effort_hours: 300, percent_complete: 50 },
      { id: 2, parent_id: 1, effort_hours: 100, percent_complete: 100 },
      { id: 3, parent_id: 1, effort_hours: 200, percent_complete: 25 },
      { id: 4, parent_id: null, effort_hours: 100, percent_complete: 0 },
    ];
    expect(projectPercentComplete(tasks)).toBe(37.5);
    expect(projectPercentComplete([])).toBe(0);
  });
  it('UT-WBS-10 | Lấy toàn bộ task hậu duệ', () => {
    const d = descendantIds([{ id: 1, parent_id: null }, { id: 2, parent_id: 1 }, { id: 3, parent_id: 2 }, { id: 4, parent_id: null }], 1);
    expect([...d].sort()).toEqual([2, 3]);
  });
});
