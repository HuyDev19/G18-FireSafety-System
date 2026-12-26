import {
  DEFAULT_INSPECTION_INTERVAL_DAYS,
  computeNextInspectionDue,
} from './inspection-next-due';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

describe('computeNextInspectionDue', () => {
  const baseDate = new Date('2026-12-26T08:00:00.000Z');

  it('cộng đúng 90 ngày khi intervalDays = 90', () => {
    const res = computeNextInspectionDue(baseDate, 90);
    expect(res.getTime() - baseDate.getTime()).toBe(90 * MS_PER_DAY);
  });

  it('cộng đúng 180 ngày khi intervalDays = 180', () => {
    const res = computeNextInspectionDue(baseDate, 180);
    expect(res.getTime() - baseDate.getTime()).toBe(180 * MS_PER_DAY);
  });

  it.each([null, undefined, 0, -5, 2.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'intervalDays không hợp lệ (%s) -> dùng mặc định 180 ngày',
    (invalidValue) => {
      const res = computeNextInspectionDue(baseDate, invalidValue);
      expect(res.getTime() - baseDate.getTime()).toBe(
        DEFAULT_INSPECTION_INTERVAL_DAYS * MS_PER_DAY,
      );
    },
  );

  it('không làm thay đổi đối tượng Date đầu vào (không mutate)', () => {
    const input = new Date('2026-12-26T08:00:00.000Z');
    const before = input.getTime();
    const res = computeNextInspectionDue(input, 90);

    expect(input.getTime()).toBe(before);
    expect(res).not.toBe(input);
  });
});
