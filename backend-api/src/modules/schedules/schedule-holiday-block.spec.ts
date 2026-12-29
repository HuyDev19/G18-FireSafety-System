import {
  addWorkingDays,
  countWorkingDaysBetween,
  isAtLeastWorkingDaysAhead,
  isWorkingDay,
  toVnDateKey,
} from './schedule-rules';

describe('schedule-rules - khối nghỉ Tết 2027 và múi giờ Việt Nam (UTC+7)', () => {
  describe('Khối nghỉ Tết 2027-02-04..10 và Chủ nhật', () => {
    it('addWorkingDays từ 2027-02-03 bỏ qua 5 ngày lễ Tết và T7/CN', () => {
      // 04-05/02 (T5-T6 lễ), 06-07/02 (T7-CN), 08-10/02 (T2-T4 lễ) -> 11/02
      const beforeTet = new Date('2027-02-03T08:00:00.000Z');
      const plus1 = addWorkingDays(beforeTet, 1);
      const plus3 = addWorkingDays(beforeTet, 3);

      expect(toVnDateKey(plus1)).toBe('2027-02-11');
      // 11/02 (T5), 12/02 (T6), bỏ qua 13-14/02 (T7-CN) -> 15/02 (T2)
      expect(toVnDateKey(plus3)).toBe('2027-02-15');
    });

    it('addWorkingDays từ Thứ Sáu 2027-02-12 cộng 1 ngày bỏ qua T7 và CN', () => {
      const friday = new Date('2027-02-12T10:00:00.000Z');
      expect(toVnDateKey(addWorkingDays(friday, 1))).toBe('2027-02-15');
      expect(isWorkingDay(new Date('2027-02-14T08:00:00.000Z'))).toBe(false);
    });

    it('countWorkingDaysBetween đi qua toàn bộ khối nghỉ Tết 2027-02-04..10', () => {
      const wed = new Date('2027-02-03T00:00:00.000Z');
      // 2027-02-10T16:59:59.999Z = 23:59:59.999 giờ VN ngày 10/02 (còn trong kỳ nghỉ Tết)
      expect(
        countWorkingDaysBetween(wed, new Date('2027-02-10T16:59:59.999Z')),
      ).toBe(0);
      expect(countWorkingDaysBetween(wed, new Date('2027-02-11T00:00:00.000Z'))).toBe(1);
      expect(countWorkingDaysBetween(wed, new Date('2027-02-14T08:00:00.000Z'))).toBe(2);
      expect(countWorkingDaysBetween(wed, new Date('2027-02-15T00:00:00.000Z'))).toBe(3);
    });

    it('isAtLeastWorkingDaysAhead tính đúng mốc báo trước 3 ngày qua Tết', () => {
      const now = new Date('2027-02-03T08:00:00.000Z');
      expect(isAtLeastWorkingDaysAhead(new Date('2027-02-12T08:00:00.000Z'), now, 3)).toBe(false);
      expect(isAtLeastWorkingDaysAhead(new Date('2027-02-15T08:00:00.000Z'), now, 3)).toBe(true);
    });
  });

  describe('Biên múi giờ Việt Nam quanh 00:00-06:59 (+07:00) sau khi sửa BUG-QA-07', () => {
    it('01:00+07 ngày lễ 2027-01-01 vẫn được nhận đúng là ngày lễ (false)', () => {
      const vnHolidayEarlyMorning = new Date('2027-01-01T01:00:00+07:00');
      const vnHolidayAtSeven = new Date('2027-01-01T07:00:00+07:00');

      expect(toVnDateKey(vnHolidayEarlyMorning)).toBe('2027-01-01');
      expect(isWorkingDay(vnHolidayEarlyMorning)).toBe(false);

      expect(toVnDateKey(vnHolidayAtSeven)).toBe('2027-01-01');
      expect(isWorkingDay(vnHolidayAtSeven)).toBe(false);
    });

    it('02:00+07 Thứ Hai 2027-01-04 là ngày làm việc (true); Thứ Bảy 06:59 là false', () => {
      const vnMondayEarlyMorning = new Date('2027-01-04T02:00:00+07:00');
      const vnSaturdayBeforeSeven = new Date('2027-01-02T06:59:59+07:00');

      expect(toVnDateKey(vnMondayEarlyMorning)).toBe('2027-01-04');
      expect(isWorkingDay(vnMondayEarlyMorning)).toBe(true);

      expect(toVnDateKey(vnSaturdayBeforeSeven)).toBe('2027-01-02');
      expect(isWorkingDay(vnSaturdayBeforeSeven)).toBe(false);
    });
  });
});
