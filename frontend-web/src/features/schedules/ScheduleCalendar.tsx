import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AlertCircle, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { ScheduleAgenda } from './ScheduleAgenda';
import { ScheduleCalendarDays } from './ScheduleCalendarDays';
import { ScheduleList } from './ScheduleList';
import { formatScheduleDay, formatSchedulePeriod, moveSchedulePeriod, scheduleQueryDay, scheduleToday, type CalendarView } from './scheduleDates';
import { useScheduleCalendar } from './useScheduleCalendar';
import type { Schedule, SchedulesQuery } from './schedules.types';

function subscribeMobile(change: () => void) {
  const media = window.matchMedia('(max-width: 1023px)');media.addEventListener('change', change);
  return () => media.removeEventListener('change', change);
}
const emptySchedules: Schedule[] = [];
const mobileSnapshot = () => window.matchMedia('(max-width: 1023px)').matches;
interface Props { view: CalendarView; anchorDate: string; filters: SchedulesQuery; filterError: string | null; navigationKey: string; onNavigate: (day: string) => void }
export function ScheduleCalendar({ view, anchorDate, filters, filterError, navigationKey, onNavigate }: Props) {
  const { resource, days, range, retry, authorized } = useScheduleCalendar(view, anchorDate, filters, !filterError, navigationKey);
  const mobile = useSyncExternalStore(subscribeMobile, mobileSnapshot, () => false);
  const [selection, setSelection] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusDetails = useRef(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const focusRetry = useRef(false);
  const today = scheduleToday();
  const selected = selection && days.includes(selection) ? selection : range && anchorDate >= range.fromDate && anchorDate <= range.toDate ? anchorDate : range?.fromDate ?? anchorDate;
  const complete = !filterError && authorized && (!range || resource.status === 'success');
  const schedules = complete ? resource.data?.schedules ?? emptySchedules : emptySchedules;
  const groups = useMemo(() => {
    const result = new Map<string, Schedule[]>();
    for (const row of schedules) {
      const day = scheduleQueryDay(row.plannedDate);
      if (day) { const group = result.get(day); if (group) group.push(row); else result.set(day, [row]); }
    }
    return result;
  }, [schedules]);
  const selectedRows = groups.get(selected) ?? [];
  const loading = !filterError && authorized && !!range && resource.status === 'loading';
  const error = filterError || !range ? null : resource.error;
  useEffect(() => {
    if (focusDetails.current) { focusDetails.current = false; headingRef.current?.focus(); }
  }, [selected]);
  useEffect(() => {
    if (focusRetry.current && !loading) { focusRetry.current = false; contentRef.current?.focus(); }
  }, [loading]);
  function selectDay(day: string, focus = false) {
    if (focus && day === selected) headingRef.current?.focus();
    else { focusDetails.current = focus; setSelection(day); }
  }
  const previous = moveSchedulePeriod(anchorDate, view, -1), next = moveSchedulePeriod(anchorDate, view, 1);
  return <div className="schedules-calendar" aria-label={view === 'month' ? 'Lịch tháng' : 'Lịch tuần'}>
    <div className="schedules-calendar-toolbar">
      <h2 aria-live="polite">{formatSchedulePeriod(anchorDate, view)}</h2>
      <nav aria-label="Điều hướng khoảng lịch">
        <button type="button" className="schedules-button schedules-page-button" disabled={!previous} aria-label={view === 'month' ? 'Tháng trước' : 'Tuần trước'} onClick={() => previous && onNavigate(previous)}><ChevronLeft size={18} aria-hidden="true" /></button>
        <button type="button" className="schedules-button" onClick={() => { const current = scheduleToday(); setSelection(current); onNavigate(current); }}>Hôm nay</button>
        <button type="button" className="schedules-button schedules-page-button" disabled={!next} aria-label={view === 'month' ? 'Tháng sau' : 'Tuần sau'} onClick={() => next && onNavigate(next)}><ChevronRight size={18} aria-hidden="true" /></button>
      </nav>
    </div>
    <p className="schedules-calendar-scope">Ngày và “Hôm nay” tính theo UTC. {range ? `Khoảng áp dụng: ${formatScheduleDay(range.fromDate, false)} – ${formatScheduleDay(range.toDate, false)}.` : 'Khoảng đang xem không giao với bộ lọc ngày đã chọn.'}</p>
    <div ref={contentRef} className="schedules-calendar-content" tabIndex={-1} aria-busy={loading}>
      {!authorized ? <p className="schedules-state" role="alert">Bạn không có quyền xem lịch kiểm tra.</p>
        : filterError ? <div className="schedules-state"><h3>Kiểm tra lại bộ lọc</h3><p>Điều chỉnh khoảng ngày hoặc đặt lại bộ lọc để tiếp tục xem lịch.</p></div>
        : error ? <div className="schedules-state schedules-error" role="alert"><AlertCircle size={24} aria-hidden="true" /><h3>Chưa thể tải đầy đủ lịch kiểm tra</h3><p>{error.message}</p>{!['BAD_REQUEST', 'UNAUTHORIZED', 'FORBIDDEN'].includes(error.code) && <button type="button" className="schedules-button" onClick={() => { focusRetry.current = true; retry(); }}><RefreshCw size={16} aria-hidden="true" />Thử lại</button>}</div>
        : loading ? <div className="schedules-state" role="status"><p>Đang tải đầy đủ lịch trong khoảng đã chọn…</p></div>
        : complete && <>
          <p className="schedules-calendar-summary" role="status">{!range ? 'Không có khoảng ngày phù hợp với bộ lọc.' : schedules.length ? `Đã tải đầy đủ ${schedules.length} lịch trong khoảng áp dụng.` : 'Không có lịch kiểm tra trong khoảng áp dụng.'}</p>
          {mobile ? <><div className="schedules-agenda-picker"><label htmlFor="schedule-agenda-day">Chọn ngày</label><input id="schedule-agenda-day" type="date" min={days[0]} max={days[days.length - 1]} value={selected} onChange={(event) => { if (days.includes(event.target.value)) selectDay(event.target.value); }} /></div><ScheduleAgenda days={days} schedules={schedules} selected={selected} today={today} onSelect={(day) => selectDay(day)} /></>
            : <ScheduleCalendarDays view={view} days={days} groups={groups} selected={selected} today={today} anchorDate={anchorDate} fromDate={filters.fromDate} toDate={filters.toDate} onSelect={selectDay} />}
          {!mobile && <section className="schedules-selected-day" aria-labelledby="schedule-day-heading">
            <h3 id="schedule-day-heading" ref={headingRef} tabIndex={-1}>{formatScheduleDay(selected)} <span>· {selectedRows.length} lịch</span></h3>
            {selectedRows.length ? <ScheduleList schedules={selectedRows} /> : <p className="schedules-day-empty">{range && selected >= range.fromDate && selected <= range.toDate ? 'Không có lịch trong ngày này theo bộ lọc hiện tại.' : 'Ngày này nằm ngoài khoảng lọc đang áp dụng.'}</p>}
          </section>}
        </>}
    </div>
  </div>;
}
