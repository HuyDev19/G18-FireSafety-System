import { INSPECTION_TYPES, SCHEDULE_STATUSES, type InspectionType, type ScheduleStatus } from './schedules.types';

export const scheduleStatusLabels: Record<ScheduleStatus, string> = {
  PLANNED: 'Đã lập lịch', IN_PROGRESS: 'Đang kiểm tra', COMPLETED: 'Hoàn thành',
  OVERDUE: 'Quá hạn', CANCELLED: 'Đã hủy',
};
export const inspectionTypeLabels: Record<InspectionType, string> = {
  PERIODIC: 'Định kỳ', SURPRISE: 'Đột xuất', REINSPECTION: 'Tái kiểm tra',
};
export function isScheduleStatus(value: string): value is ScheduleStatus {
  return SCHEDULE_STATUSES.some((status) => status === value);
}
export function isInspectionType(value: string): value is InspectionType {
  return INSPECTION_TYPES.some((type) => type === value);
}
export const scheduleNumberFormat = new Intl.NumberFormat('vi-VN');
