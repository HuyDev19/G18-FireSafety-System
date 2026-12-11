/** FR-05 uses UTC calendar days. Leader date convention confirmed 2026-12-07. */
export function isScheduleDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function isScheduleTimestamp(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)
    && isScheduleDate(value.slice(0, 10)) && Number.isFinite(Date.parse(value));
}

const dateFormat = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC',
});
export function formatScheduleDate(value: string): string {
  return isScheduleTimestamp(value) ? dateFormat.format(new Date(value)) : 'Chưa cập nhật';
}

export function isScheduleRangeValid(fromDate?: string, toDate?: string): boolean {
  return (!fromDate || isScheduleDate(fromDate)) && (!toDate || isScheduleDate(toDate))
    && (!fromDate || !toDate || fromDate <= toDate);
}

/** Match Backend startOfUtcDay(new Date(value)) without depending on browser timezone. */
export function scheduleQueryDay(value: string): string | null {
  if (isScheduleDate(value)) return value;
  return isScheduleTimestamp(value) ? new Date(value).toISOString().slice(0, 10) : null;
}

/** Query bounds include the full UTC day, independent of the browser timezone. */
export function serializeScheduleDateBoundary(value: string, edge: 'from' | 'to'): string | null {
  const day = scheduleQueryDay(value);
  return day ? `${day}T${edge === 'from' ? '00:00:00.000' : '23:59:59.999'}Z` : null;
}

/** S06/S07 payload utility only: 01:30 UTC = 08:30 Asia/Ho_Chi_Minh. No mutation. */
export function serializeSchedulePlannedDate(day: string): string {
  if (!isScheduleDate(day)) throw new RangeError('Invalid schedule calendar day');
  return `${day}T01:30:00.000Z`;
}

export type CalendarView = 'month' | 'week';
export function scheduleToday(now: Date = new Date()): string { return now.toISOString().slice(0, 10); }
export function isCalendarAnchor(value: string): boolean {
  return isScheduleDate(value) && value >= '0001-01-01' && value <= '9998-12-31';
}
function utcDate(day: string): Date { return new Date(`${day}T00:00:00.000Z`); }
function addDays(day: string, count: number): string {
  const date = utcDate(day); date.setUTCDate(date.getUTCDate() + count); return scheduleToday(date);
}
export function getScheduleDays(anchor: string, view: CalendarView): string[] {
  const first = view === 'month' ? `${anchor.slice(0, 7)}-01` : anchor;
  const start = addDays(first, -((utcDate(first).getUTCDay() + 6) % 7));
  if (view === 'week') return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const last = utcDate(first); last.setUTCMonth(last.getUTCMonth() + 1, 0);
  const lastDay = scheduleToday(last), end = addDays(lastDay, 6 - ((last.getUTCDay() + 6) % 7));
  const length = Math.round((utcDate(end).getTime() - utcDate(start).getTime()) / 86400000) + 1;
  return Array.from({ length }, (_, i) => addDays(start, i));
}
export function moveSchedulePeriod(anchor: string, view: CalendarView, direction: -1 | 1): string | null {
  const date = utcDate(view === 'month' ? `${anchor.slice(0, 7)}-01` : anchor);
  if (view === 'month') date.setUTCMonth(date.getUTCMonth() + direction);
  else date.setUTCDate(date.getUTCDate() + direction * 7);
  const result = scheduleToday(date);
  return isCalendarAnchor(result) ? result : null;
}
export function intersectScheduleRange(start: string, end: string, fromDate?: string, toDate?: string): { fromDate: string; toDate: string } | null {
  if (!isScheduleDate(start) || !isScheduleDate(end) || !isScheduleRangeValid(fromDate, toDate)) return null;
  const from = fromDate && fromDate > start ? fromDate : start, to = toDate && toDate < end ? toDate : end;
  return from <= to ? { fromDate: from, toDate: to } : null;
}
const dayLabel = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
const monthLabel = new Intl.DateTimeFormat('vi-VN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
export function formatScheduleDay(day: string, weekday = true): string { return (weekday ? dayLabel : dateFormat).format(utcDate(day)); }
export function formatSchedulePeriod(anchor: string, view: CalendarView): string {
  const days = getScheduleDays(anchor, view);
  return view === 'month' ? monthLabel.format(utcDate(anchor)) : `${formatScheduleDay(days[0], false)} – ${formatScheduleDay(days[6], false)}`;
}
