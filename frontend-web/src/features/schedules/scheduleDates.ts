/** FR-05 currently groups and validates calendar days in UTC on the Backend. */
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
