import { useMemo } from 'react';
import { getScheduleCalendar } from './scheduleCalendar.api';
import { useScheduleResource } from './useSchedules';
import type { SchedulesQuery } from './schedules.types';
import { getScheduleDays, intersectScheduleRange, type CalendarView } from './scheduleDates';

export function useScheduleCalendar(view: CalendarView, anchorDate: string, filters: SchedulesQuery, enabled: boolean, navigationKey: string) {
  const days = useMemo(() => getScheduleDays(anchorDate, view), [anchorDate, view]);
  const range = intersectScheduleRange(days[0], days[days.length - 1], filters.fromDate, filters.toDate);
  const query = useMemo<SchedulesQuery>(() => ({
    ...(filters.inspectionType ? { inspectionType: filters.inspectionType } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    fromDate: range?.fromDate, toDate: range?.toDate,
  }), [filters.status, filters.inspectionType, range?.fromDate, range?.toDate]);
  const result = useScheduleResource(query, enabled && !!range, navigationKey, getScheduleCalendar);
  return { ...result, days, range };
}
