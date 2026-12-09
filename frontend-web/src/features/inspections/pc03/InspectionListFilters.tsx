import { BUTTON, INPUT } from './constants';
import { reportLabels, type RegisterQuery, type ReportStatus } from './pc03.api';

export function InspectionListFilters({ value, set, leader }: {
  value: RegisterQuery; set: (next: RegisterQuery) => void; leader: boolean;
}) {
  return <section aria-label="Bộ lọc biên bản" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto] lg:items-end">
    <label>Tìm cơ sở<input className={INPUT} type="search" placeholder="Tên hoặc mã cơ sở" value={value.search}
      onChange={e => set({ ...value, search: e.target.value })} /></label>
    <label>Trạng thái<select className={INPUT} value={value.status}
      onChange={e => set({ ...value, status: e.target.value as ReportStatus | '' })}>
      <option value="">Tất cả trạng thái</option>{Object.entries(reportLabels).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
    </select></label>
    <label>Từ ngày<input type="date" className={INPUT} value={value.fromDate} max={value.toDate} onChange={e => set({ ...value, fromDate: e.target.value })} /></label>
    <label>Đến ngày<input type="date" className={INPUT} value={value.toDate} min={value.fromDate} onChange={e => set({ ...value, toDate: e.target.value })} /></label>
    {leader && <button className={BUTTON} aria-pressed={value.status === 'SUBMITTED'} onClick={() => set({ ...value, status: value.status === 'SUBMITTED' ? '' : 'SUBMITTED' })}>Chờ duyệt</button>}
  </section>;
}
