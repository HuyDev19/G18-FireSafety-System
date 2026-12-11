import { getSchedules, SchedulesApiError } from './schedules.api';
import { scheduleQueryDay } from './scheduleDates';
import type { Schedule, SchedulesQuery } from './schedules.types';

export interface ScheduleCalendarData { schedules: Schedule[]; total: number }
const MAX_CALENDAR_PAGES = 100;

/** A bounded, verified snapshot of one visible date range. No partial success is published. */
export async function getScheduleCalendar(query: SchedulesQuery, signal?: AbortSignal): Promise<ScheduleCalendarData> {
  const fromDate = query.fromDate && scheduleQueryDay(query.fromDate), toDate = query.toDate && scheduleQueryDay(query.toDate);
  if (!fromDate || !toDate || fromDate > toDate) throw new SchedulesApiError('BAD_REQUEST');
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const first = await getSchedules({ ...query, fromDate, toDate, page: 1, limit: 100 }, signal);
      const { total, totalPages } = first.meta;
      if (totalPages > MAX_CALENDAR_PAGES) throw new SchedulesApiError('INCOMPLETE_DATA');
      const rows = new Map<string, Schedule>();
      for (let page = 1; page <= Math.max(1, totalPages); page += 1) {
        const result = page === 1 ? first : await getSchedules({ ...query, fromDate, toDate, page, limit: 100 }, signal);
        if (result.meta.total !== total || result.meta.totalPages !== totalPages
          || result.data.length !== Math.min(100, Math.max(0, total - (page - 1) * 100))) {
          throw new SchedulesApiError('INCOMPLETE_DATA');
        }
        for (const row of result.data) {
          const day = scheduleQueryDay(row.plannedDate);
          if (!day || day < fromDate || day > toDate || (query.status && row.status !== query.status)) {
            throw new SchedulesApiError('MALFORMED_RESPONSE');
          }
          rows.set(row.id.toLowerCase(), row);
        }
      }
      if (rows.size !== total) throw new SchedulesApiError('INCOMPLETE_DATA');
      return { schedules: [...rows.values()].sort((a, b) => Date.parse(a.plannedDate) - Date.parse(b.plannedDate) || a.id.localeCompare(b.id)), total };
    } catch (error: unknown) {
      // A changing dataset gets one fresh attempt, never an unbounded page loop.
      if (!(error instanceof SchedulesApiError) || error.code !== 'INCOMPLETE_DATA' || attempt === 1 || signal?.aborted) throw error;
    }
  }
  throw new SchedulesApiError('INCOMPLETE_DATA');
}
