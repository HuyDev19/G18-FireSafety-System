import {
  addWorkingDays,
  countWorkingDaysBetween,
  isAtLeastWorkingDaysAhead,
  isWorkingDay,
  toUtcDateKey,
} from './schedule-rules';

describe('schedule-rules - khối nghỉ Tết 2027 và hành vi múi giờ UTC', () => {
  describe('Khối nghỉ Tết 2027-02-04..10 và Chủ nhật', () => {
    it('addWorkingDays từ 2027-02-03 bỏ qua 5 ngày lễ Tết và T7/CN', () => {
      // 04-05/02 (T5-T6 lễ), 06-07/02 (T7-CN), 08-10/02 (T2-T4 lễ) -> ngày làm việc tiếp là 11/02
      const beforeTet = new Date('2027-02-03T08:00:00.000Z');
      const plus1 = addWorkingDays(beforeTet, 1);
      const plus3 = addWorkingDays(beforeTet, 3);

      expect(toUtcDateKey(plus1)).toBe('2027-02-11');
      // 11/02 (T5), 12/02 (T6), bỏ qua 13-14/02 (T7-CN) -> 15/02 (T2)
      expect(toUtcDateKey(plus3)).toBe('2027-02-15');
    });

    it('addWorkingDays từ Thứ Sáu 2027-02-12 cộng 1 ngày bỏ qua Thứ Bảy và Chủ nhật', () => {
      const friday = new Date('2027-02-12T10:00:00.000Z');
      expect(toUtcDateKey(addWorkingDays(friday, 1))).toBe('2027-02-15');
      expect(isWorkingDay(new Date('2027-02-14T08:00:00.000Z'))).toBe(false);
    });

    it('countWorkingDaysBetween đi qua toàn bộ khối nghỉ Tết 2027-02-04..10 và cuối tuần', () => {
      const wed = new Date('2027-02-03T00:00:00.000Z');
      expect(countWorkingDaysBetween(wed, new Date('2027-02-10T23:59:59.000Z'))).toBe(0);
      expect(countWorkingDaysBetween(wed, new Date('2027-02-11T00:00:00.000Z'))).toBe(1);
      expect(countWorkingDaysBetween(wed, new Date('2027-02-14T08:00:00.000Z'))).toBe(2);
      expect(countWorkingDaysBetween(wed, new Date('2027-02-15T00:00:00.000Z'))).toBe(3);
    });

    it('isAtLeastWorkingDaysAhead tính đúng mốc báo trước 3 ngày xuyên qua kỳ nghỉ Tết', () => {
      const now = new Date('2027-02-03T08:00:00.000Z');
      expect(isAtLeastWorkingDaysAhead(new Date('2027-02-12T08:00:00.000Z'), now, 3)).toBe(false);
      expect(isAtLeastWorkingDaysAhead(new Date('2027-02-15T08:00:00.000Z'), now, 3)).toBe(true);
    });
  });

  describe('Characterization múi giờ UTC quanh 00:00-06:59 giờ Việt Nam (+07:00)', () => {
    // Lưu ý: Các test dưới đây chỉ ghi nhận hành vi hiện tại (tính theo ngày UTC),
    // KHÔNG khẳng định hành vi này là đúng về mặt nghiệp vụ theo giờ Việt Nam.
    it('ghi nhận hành vi hiện tại: 01:00+07 ngày lễ 2027-01-01 bị hiểu là 2026-12-31 UTC', () => {
      const vnHolidayEarlyMorning = new Date('2027-01-01T01:00:00+07:00');
      const vnHolidayAtSeven = new Date('2027-01-01T07:00:00+07:00');

      expect(toUtcDateKey(vnHolidayEarlyMorning)).toBe('2026-12-31');
      expect(isWorkingDay(vnHolidayEarlyMorning)).toBe(true);

      expect(toUtcDateKey(vnHolidayAtSeven)).toBe('2027-01-01');
      expect(isWorkingDay(vnHolidayAtSeven)).toBe(false);
    });

    it('ghi nhận hành vi hiện tại: 02:00+07 Thứ Hai 2027-01-04 bị hiểu là Chủ nhật UTC', () => {
      const vnMondayEarlyMorning = new Date('2027-01-04T02:00:00+07:00');
      const vnSaturdayBeforeSeven = new Date('2027-01-02T06:59:59+07:00');

      expect(toUtcDateKey(vnMondayEarlyMorning)).toBe('2027-01-03');
      expect(isWorkingDay(vnMondayEarlyMorning)).toBe(false);

      expect(toUtcDateKey(vnSaturdayBeforeSeven)).toBe('2027-01-01');
      expect(isWorkingDay(vnSaturdayBeforeSeven)).toBe(false);
    });
  });
});
