import { RiskLevelCode } from '@prisma/client';
import {
  addWorkingDays,
  countWorkingDaysBetween,
  getRecurrenceMonths,
  isAtLeastWorkingDaysAhead,
  MIN_NOTICE_WORKING_DAYS,
  suggestNextDate,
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
      expect(result.toISOString()).toBe('2026-12-02T00:00:00.000Z');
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
});
