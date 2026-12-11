import { formatScheduleDay, type CalendarView } from './scheduleDates';
import { inspectionTypeLabels, scheduleStatusLabels } from './schedules.presentation';
import type { Schedule } from './schedules.types';

interface Props {
  view: CalendarView; days: string[]; groups: Map<string, Schedule[]>; selected: string; today: string; anchorDate: string;
  fromDate?: string; toDate?: string; onSelect: (day: string, focus?: boolean) => void;
}
export function ScheduleCalendarDays({ view, days, groups, selected, today, anchorDate, fromDate, toDate, onSelect }: Props) {
  const previewLimit = view === 'month' ? 2 : 3;
  return <>
    <div className="schedules-weekdays" aria-hidden="true">{['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ Nhật'].map((day) => <span key={day}>{day}</span>)}</div>
    <ol className={`schedules-calendar-days schedules-calendar-days--${view}`} aria-label={view === 'month' ? 'Các ngày trong lịch tháng' : 'Các ngày trong lịch tuần'}>
      {days.map((day) => {
        const rows = groups.get(day) ?? [];
        const outside = view === 'month' && day.slice(0, 7) !== anchorDate.slice(0, 7);
        const excluded = !!(fromDate && day < fromDate) || !!(toDate && day > toDate);
        return <li key={day} className={`schedules-calendar-day${outside ? ' schedules-calendar-day--outside' : ''}${selected === day ? ' schedules-calendar-day--selected' : ''}${excluded ? ' schedules-calendar-day--excluded' : ''}`}>
          <button type="button" className="schedules-day-button" aria-label={`${formatScheduleDay(day)}, ${rows.length} lịch${excluded ? ', ngoài khoảng lọc' : ''}`}
            aria-current={today === day ? 'date' : undefined} aria-pressed={selected === day} onClick={() => onSelect(day)}>
            <span>{day.slice(8)}{view === 'week' && `/${day.slice(5, 7)}`}</span>
            {today === day ? <span className="schedules-today-label">Hôm nay</span> : <span className="schedules-day-count">{rows.length} lịch</span>}
          </button>
          <ul className="schedules-day-previews">{rows.slice(0, previewLimit).map((row) => <li key={row.id}>
            <span className="schedules-preview-name" title={row.facility.name}>{row.facility.name}</span>
            {view === 'week' && <><span className="schedules-preview-meta">{inspectionTypeLabels[row.inspectionType]}</span><span className="schedules-preview-name schedules-preview-meta" title={row.inspector.fullName}>{row.inspector.fullName}</span></>}
            <span className={`schedules-badge schedules-status-${row.status.toLowerCase()}`}><span aria-hidden="true" />{scheduleStatusLabels[row.status]}</span>
          </li>)}</ul>
          {rows.length > previewLimit && <button type="button" className="schedules-more" aria-label={`Xem đầy đủ ${rows.length} lịch ngày ${formatScheduleDay(day)}`} onClick={() => onSelect(day, true)}>+{rows.length - previewLimit} lịch</button>}
        </li>;
      })}
    </ol>
  </>;
}
