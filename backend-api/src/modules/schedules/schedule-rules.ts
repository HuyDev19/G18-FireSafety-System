/**
 * Quy tắc tính toán lịch kiểm tra PCCC (FR-05).
 * - Ngày được chuẩn hóa theo múi UTC.
 * - Ngày làm việc là Thứ 2 đến Thứ 6; chưa xét ngày lễ.
 */
import { BadRequestException } from '@nestjs/common';
import { RiskLevelCode } from '@prisma/client';

/** Số ngày làm việc tối thiểu phải báo trước đối với lịch kiểm tra định kỳ (NĐ 105/2025 Điều 14) */
export const MIN_NOTICE_WORKING_DAYS = 3;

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
 * Kiểm tra một ngày có phải ngày làm việc hay không (Thứ 2 - Thứ 6; chưa xét ngày lễ).
 */
export function isWorkingDay(date: Date): boolean {
  const day = date.getUTCDay();
  return day >= 1 && day <= 5;
}

/**
 * Cộng thêm `n` ngày làm việc tính từ ngày `from` (bỏ qua Thứ 7 và Chủ nhật).
 */
export function addWorkingDays(from: Date, n: number): Date {
  const current = startOfUtcDay(from);
  let remaining = Math.max(0, Math.floor(n));
  while (remaining > 0) {
    current.setUTCDate(current.getUTCDate() + 1);
    if (isWorkingDay(current)) {
      remaining -= 1;
    }
  }
  return current;
}

/**
 * Đếm số ngày làm việc từ sau ngày `from` đến hết ngày `to` (theo lịch UTC, T2-T6).
 */
export function countWorkingDaysBetween(from: Date, to: Date): number {
  const start = startOfUtcDay(from);
  const end = startOfUtcDay(to);
  if (end.getTime() <= start.getTime()) {
    return 0;
  }

  let count = 0;
  const cursor = new Date(start);
  while (cursor.getTime() < end.getTime()) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    if (isWorkingDay(cursor)) {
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
): boolean {
  return countWorkingDaysBetween(now, planned) >= minWorkingDays;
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
 * Kiểm tra chuyển đổi trạng thái hợp lệ và bắt buộc ghi chú khi dời ngày hoặc hủy lịch.
 */
export function validateStatusTransition(
  currentStatus: ScheduleStatus,
  targetStatus: ScheduleStatus,
  isChangingDate: boolean,
  rescheduleNote?: string,
): void {
  if (targetStatus === ScheduleStatus.COMPLETED) {
    throw new BadRequestException(
      'Lịch chỉ được hoàn thành khi Lãnh đạo duyệt biên bản kiểm tra',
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
