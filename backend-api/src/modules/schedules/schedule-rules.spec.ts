import { BadRequestException } from '@nestjs/common';
import { RiskLevelCode } from '@prisma/client';
import {
  addWorkingDays,
  countWorkingDaysBetween,
  getRecurrenceMonths,
  isAtLeastWorkingDaysAhead,
  isWorkingDay,
  MIN_NOTICE_WORKING_DAYS,
  ScheduleStatus,
  suggestNextDate,
  validateStatusTransition,
} from './schedule-rules';

describe('schedule-rules', () => {
  describe('Quy tắc 3 ngày làm việc (T2-T6, bỏ T7/CN)', () => {
    it('Thứ 6 -> Thứ 4 tuần sau (3 ngày làm việc) đạt điều kiện', () => {
      const friday = new Date('2026-11-27T08:00:00.000Z');
      const wednesday = new Date('2026-12-02T09:00:00.000Z');

      expect(countWorkingDaysBetween(friday, wednesday)).toBe(3);
      expect(isAtLeastWorkingDaysAhead(wednesday, friday, MIN_NOTICE_WORKING_DAYS)).toBe(true);
    });

    it('Thứ 6 -> Thứ 2 tuần sau (1 ngày làm việc) không đạt điều kiện', () => {
      const friday = new Date('2026-11-27T08:00:00.000Z');
      const monday = new Date('2026-11-30T09:00:00.000Z');

      expect(countWorkingDaysBetween(friday, monday)).toBe(1);
      expect(isAtLeastWorkingDaysAhead(monday, friday, MIN_NOTICE_WORKING_DAYS)).toBe(false);
    });

    it('Thứ 6 -> Thứ 3 tuần sau (2 ngày làm việc) không đạt điều kiện', () => {
      const friday = new Date('2026-11-27T08:00:00.000Z');
      const tuesday = new Date('2026-12-01T09:00:00.000Z');

      expect(countWorkingDaysBetween(friday, tuesday)).toBe(2);
      expect(isAtLeastWorkingDaysAhead(tuesday, friday, MIN_NOTICE_WORKING_DAYS)).toBe(false);
    });

    it('addWorkingDays bỏ qua cuối tuần chính xác', () => {
      const friday = new Date('2026-11-27T08:00:00.000Z');
      const result = addWorkingDays(friday, 3);
      // 00:00 giờ VN ngày 2026-12-02 = 2026-12-01T17:00:00.000Z
      expect(result.toISOString()).toBe('2026-12-01T17:00:00.000Z');
    });
  });

  describe('Chu kỳ gợi ý theo mức độ nguy hiểm (HIGH/MEDIUM/LOW)', () => {
    it('trả về 3 tháng cho HIGH, 6 tháng cho MEDIUM, 12 tháng cho LOW', () => {
      expect(getRecurrenceMonths(RiskLevelCode.HIGH)).toBe(3);
      expect(getRecurrenceMonths(RiskLevelCode.MEDIUM)).toBe(6);
      expect(getRecurrenceMonths(RiskLevelCode.LOW)).toBe(12);
    });

    it('suggestNextDate cộng đúng số tháng tương ứng', () => {
      const planned = new Date('2026-12-01T08:30:00.000Z');
      expect(suggestNextDate(planned, RiskLevelCode.HIGH).toISOString()).toBe(
        '2027-03-01T08:30:00.000Z',
      );
      expect(suggestNextDate(planned, RiskLevelCode.MEDIUM).toISOString()).toBe(
        '2027-06-01T08:30:00.000Z',
      );
      expect(suggestNextDate(planned, RiskLevelCode.LOW).toISOString()).toBe(
        '2027-12-01T08:30:00.000Z',
      );
    });
  });

  describe('Ngày lễ và isWorkingDay (2026-2027)', () => {
    it('2027-01-01 (Thứ 6, ngày lễ) -> false; 2027-02-04 -> false', () => {
      expect(isWorkingDay(new Date('2027-01-01T08:00:00.000Z'))).toBe(false);
      expect(isWorkingDay(new Date('2027-02-04T08:00:00.000Z'))).toBe(false);
    });

    it('2027-01-05 (Thứ 3) -> true; Thứ 7, Chủ nhật -> false', () => {
      expect(isWorkingDay(new Date('2027-01-05T08:00:00.000Z'))).toBe(true);
      expect(isWorkingDay(new Date('2027-01-02T08:00:00.000Z'))).toBe(false);
      expect(isWorkingDay(new Date('2027-01-03T08:00:00.000Z'))).toBe(false);
    });

    it('truyền holidays rỗng thì 2027-01-01 -> true', () => {
      const emptyHolidays = new Set<string>();
      expect(isWorkingDay(new Date('2027-01-01T08:00:00.000Z'), emptyHolidays)).toBe(true);
    });

    it('addWorkingDays và countWorkingDaysBetween bỏ qua ngày lễ và cuối tuần', () => {
      const wed = new Date('2026-12-30T08:00:00.000Z');
      const mon = new Date('2027-01-04T09:00:00.000Z');
      // 00:00 giờ VN ngày 2027-01-04 = 2027-01-03T17:00:00.000Z
      expect(addWorkingDays(wed, 2).toISOString()).toBe('2027-01-03T17:00:00.000Z');
      expect(countWorkingDaysBetween(wed, mon)).toBe(2);
    });
  });

  describe('validateStatusTransition (dời ngày & OVERDUE -> PLANNED)', () => {
    it('CANCELLED hoặc COMPLETED khi có đổi ngày -> 400', () => {
      expect(() =>
        validateStatusTransition(
          ScheduleStatus.CANCELLED,
          ScheduleStatus.CANCELLED,
          true,
          'Dời ngày',
        ),
      ).toThrow(BadRequestException);
      expect(() =>
        validateStatusTransition(
          ScheduleStatus.COMPLETED,
          ScheduleStatus.COMPLETED,
          true,
          'Dời ngày',
        ),
      ).toThrow(BadRequestException);
    });

    it('OVERDUE -> PLANNED không đổi ngày -> 400; có đổi ngày -> hợp lệ', () => {
      expect(() =>
        validateStatusTransition(ScheduleStatus.OVERDUE, ScheduleStatus.PLANNED, false),
      ).toThrow(BadRequestException);
      expect(() =>
        validateStatusTransition(
          ScheduleStatus.OVERDUE,
          ScheduleStatus.PLANNED,
          true,
          'Dời lịch sang ngày mới',
        ),
      ).not.toThrow();
    });
  });
});
