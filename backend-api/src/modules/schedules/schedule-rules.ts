/**
 * Quy tắc tính toán lịch kiểm tra PCCC (FR-05).
 * - Ngày được chuẩn hóa theo múi UTC.
 * - Ngày làm việc là Thứ 2 đến Thứ 6; chưa xét ngày lễ.
 */
import { BadRequestException } from '@nestjs/common';
import { RiskLevelCode } from '@prisma/client';

/** Số ngày làm việc tối thiểu phải báo trước cho lịch định kỳ (NĐ 105/2025 Điều 14) */
export const MIN_NOTICE_WORKING_DAYS = 3;

/**
 * Danh sách ngày nghỉ lễ, Tết năm 2026-2027 (YYYY-MM-DD, giờ UTC).
 * Nguồn: VTC News; Tết theo TB 11483/TB-BNV; 27/7 và 24/11 theo Luật sửa đổi BLLĐ
 * hiệu lực 01/03/2027 (một phần còn tạm thời).
 */
export const VIETNAM_HOLIDAYS_2026_2027: ReadonlySet<string> = new Set([
  '2027-01-01',
  '2027-02-04',
  '2027-02-05',
  '2027-02-08',
  '2027-02-09',
  '2027-02-10',
  '2027-04-16',
  '2027-04-30',
  '2027-05-03',
  '2027-07-27',
  '2027-09-02',
  '2027-09-03',
  '2027-11-24',
]);

export enum ScheduleStatus {
  PLANNED = 'PLANNED',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  OVERDUE = 'OVERDUE',
  CANCELLED = 'CANCELLED',
}

export enum InspectionType {
  PERIODIC = 'PERIODIC',
  SURPRISE = 'SURPRISE',
  REINSPECTION = 'REINSPECTION',
}

export const RECURRENCE_MONTHS_BY_RISK: Record<RiskLevelCode, number> = {
  [RiskLevelCode.HIGH]: 3,
  [RiskLevelCode.MEDIUM]: 6,
  [RiskLevelCode.LOW]: 12,
};

export const ALLOWED_STATUS_TRANSITIONS: Record<ScheduleStatus, ScheduleStatus[]> = {
  [ScheduleStatus.PLANNED]: [ScheduleStatus.IN_PROGRESS, ScheduleStatus.CANCELLED],
  [ScheduleStatus.IN_PROGRESS]: [ScheduleStatus.CANCELLED],
  [ScheduleStatus.OVERDUE]: [
    ScheduleStatus.IN_PROGRESS,
    ScheduleStatus.CANCELLED,
    ScheduleStatus.PLANNED,
  ],
  [ScheduleStatus.COMPLETED]: [],
  [ScheduleStatus.CANCELLED]: [],
};

/**
 * Chuẩn hóa Date về đầu ngày UTC (00:00:00.000Z) để so sánh ngày nhất quán.
 */
export function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 0, 0, 0, 0));
}

/**
 * Chuẩn hóa Date về cuối ngày UTC (23:59:59.999Z).
 */
export function endOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 23, 59, 59, 999));
}

/**
 * Chuyển Date sang chuỗi 'YYYY-MM-DD' theo giờ UTC.
 */
export function toUtcDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Kiểm tra một ngày có phải ngày làm việc hay không (Thứ 2 - Thứ 6 và không thuộc ngày lễ).
 */
export function isWorkingDay(
  date: Date,
  holidays: ReadonlySet<string> = VIETNAM_HOLIDAYS_2026_2027,
): boolean {
  const day = date.getUTCDay();
  if (day < 1 || day > 5) {
    return false;
  }
  return !holidays.has(toUtcDateKey(date));
}

/**
 * Cộng thêm `n` ngày làm việc tính từ ngày `from` (bỏ qua Thứ 7, Chủ nhật và ngày lễ).
 */
export function addWorkingDays(
  from: Date,
  n: number,
  holidays: ReadonlySet<string> = VIETNAM_HOLIDAYS_2026_2027,
): Date {
  const current = startOfUtcDay(from);
  let remaining = Math.max(0, Math.floor(n));
  while (remaining > 0) {
    current.setUTCDate(current.getUTCDate() + 1);
    if (isWorkingDay(current, holidays)) {
      remaining -= 1;
    }
  }
  return current;
}

/**
 * Đếm số ngày làm việc từ sau ngày `from` đến hết ngày `to` (theo lịch UTC, T2-T6, trừ ngày lễ).
 */
export function countWorkingDaysBetween(
  from: Date,
  to: Date,
  holidays: ReadonlySet<string> = VIETNAM_HOLIDAYS_2026_2027,
): number {
  const start = startOfUtcDay(from);
  const end = startOfUtcDay(to);
  if (end.getTime() <= start.getTime()) {
    return 0;
  }

  let count = 0;
  const cursor = new Date(start);
  while (cursor.getTime() < end.getTime()) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    if (isWorkingDay(cursor, holidays)) {
      count += 1;
    }
  }
  return count;
}

/**
 * Kiểm tra `planned` có cách `now` tối thiểu `minWorkingDays` ngày làm việc hay không.
 */
export function isAtLeastWorkingDaysAhead(
  planned: Date,
  now: Date,
  minWorkingDays = MIN_NOTICE_WORKING_DAYS,
  holidays: ReadonlySet<string> = VIETNAM_HOLIDAYS_2026_2027,
): boolean {
  return countWorkingDaysBetween(now, planned, holidays) >= minWorkingDays;
}

/**
 * Lấy chu kỳ kiểm tra định kỳ (số tháng) theo mức độ nguy hiểm của cơ sở.
 */
export function getRecurrenceMonths(riskLevel: RiskLevelCode): number {
  return RECURRENCE_MONTHS_BY_RISK[riskLevel] ?? 12;
}

/**
 * Gợi ý ngày kiểm tra kế tiếp tính từ `planned` dựa trên `riskLevel`.
 */
export function suggestNextDate(planned: Date, riskLevel: RiskLevelCode): Date {
  const months = getRecurrenceMonths(riskLevel);
  const next = new Date(planned.getTime());
  next.setUTCMonth(next.getUTCMonth() + months);
  return next;
}

/**
 * Chặn dời ngày đối với lịch đã hoàn thành hoặc đã hủy.
 */
export function assertRescheduleAllowed(currentStatus: ScheduleStatus): void {
  if (
    currentStatus === ScheduleStatus.CANCELLED ||
    currentStatus === ScheduleStatus.COMPLETED
  ) {
    throw new BadRequestException(
      'Không thể dời ngày lịch kiểm tra đã hoàn thành hoặc đã hủy',
    );
  }
}

/**
 * Kiểm tra chuyển đổi trạng thái hợp lệ và bắt buộc ghi chú khi dời ngày hoặc hủy lịch.
 */
export function validateStatusTransition(
  currentStatus: ScheduleStatus,
  targetStatus: ScheduleStatus,
  isChangingDate: boolean,
  rescheduleNote?: string,
): void {
  if (isChangingDate) {
    assertRescheduleAllowed(currentStatus);
  }

  if (targetStatus === ScheduleStatus.COMPLETED) {
    throw new BadRequestException(
      'Lịch chỉ được hoàn thành khi Lãnh đạo duyệt biên bản kiểm tra',
    );
  }

  if (
    currentStatus === ScheduleStatus.OVERDUE &&
    targetStatus === ScheduleStatus.PLANNED &&
    !isChangingDate
  ) {
    throw new BadRequestException(
      'Phải chọn ngày kiểm tra mới (plannedDate) khi chuyển lịch từ OVERDUE về PLANNED',
    );
  }

  // Cho phép giữ nguyên trạng thái khi dời ngày (ví dụ PLANNED -> PLANNED với plannedDate mới)
  // Cho phép OVERDUE -> PLANNED khi dời ngày về một ngày hợp lệ
  if (!(isChangingDate && targetStatus === currentStatus)) {
    const allowedTargets = ALLOWED_STATUS_TRANSITIONS[currentStatus] ?? [];
    if (!allowedTargets.includes(targetStatus)) {
      throw new BadRequestException(
        `Không thể chuyển trạng thái lịch từ ${currentStatus} sang ${targetStatus}`,
      );
    }
  }

  const needsNote = targetStatus === ScheduleStatus.CANCELLED || isChangingDate;
  if (needsNote && (!rescheduleNote || rescheduleNote.trim().length === 0)) {
    throw new BadRequestException(
      'Vui lòng nhập ghi chú lý do (rescheduleNote) khi dời ngày hoặc hủy lịch kiểm tra',
    );
  }
}
