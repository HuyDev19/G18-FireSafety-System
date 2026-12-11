import { ScheduleActions } from './ScheduleActions';
import { Link } from 'react-router-dom';
import { formatScheduleDay, scheduleQueryDay } from './scheduleDates';
import { inspectionTypeLabels, scheduleStatusLabels } from './schedules.presentation';
import type { Schedule } from './schedules.types';

interface Props { days: string[]; schedules: Schedule[]; selected: string; today: string; onSelect: (day: string) => void }
export function ScheduleAgenda({ days, schedules, selected, today, onSelect }: Props) {
  const groups = new Map<string, Schedule[]>();
  for (const row of schedules) {
    const day = scheduleQueryDay(row.plannedDate);
    if (day) { const group = groups.get(day); if (group) group.push(row); else groups.set(day, [row]); }
  }
  const visibleDays = days.filter((day) => groups.has(day) || day === selected);
  return <div className="schedules-agenda">
    {visibleDays.map((day) => <section key={day} aria-label={formatScheduleDay(day)} className={selected === day ? 'schedules-agenda-day schedules-agenda-day--selected' : 'schedules-agenda-day'}>
      <h3><button type="button" className="schedules-day-button" aria-pressed={selected === day} aria-current={today === day ? 'date' : undefined} onClick={() => onSelect(day)}>
        {formatScheduleDay(day)}{today === day && <span className="schedules-today-label">Hôm nay</span>}
      </button></h3>
      {groups.has(day) ? <ul className="schedules-agenda-items">{groups.get(day)?.map((row) => <li key={row.id}>
        <span className="schedules-code">{row.facility.code}</span><Link className="schedules-facility-link" to={`/facilities/${row.facilityId}`}>{row.facility.name}</Link>
        <p className="schedules-agenda-meta">{inspectionTypeLabels[row.inspectionType]} · Cán bộ: {row.inspector.fullName}</p>
        <span className={`schedules-badge schedules-status-${row.status.toLowerCase()}`}><span aria-hidden="true" />{scheduleStatusLabels[row.status]}</span>
        {row.rescheduleNote?.trim() && <p className="schedules-note">Lý do dời / hủy: {row.rescheduleNote}</p>}
        <ScheduleActions schedule={row} />
      </li>)}</ul> : <p className="schedules-day-empty">Không có lịch trong ngày này theo bộ lọc hiện tại.</p>}
    </section>)}
  </div>;
}
