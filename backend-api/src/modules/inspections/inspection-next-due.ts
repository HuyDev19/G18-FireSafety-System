export const DEFAULT_INSPECTION_INTERVAL_DAYS = 180;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Tính hạn kiểm tra định kỳ tiếp theo từ thời điểm phê duyệt biên bản PC03.
 * Nếu intervalDays không hợp lệ (null/undefined, <= 0, không nguyên) thì dùng 180 ngày.
 */
export function computeNextInspectionDue(
  from: Date,
  intervalDays: number | null | undefined,
): Date {
  const days =
    typeof intervalDays === 'number' &&
    Number.isInteger(intervalDays) &&
    intervalDays > 0
      ? intervalDays
      : DEFAULT_INSPECTION_INTERVAL_DAYS;
  return new Date(from.getTime() + days * MS_PER_DAY);
}
