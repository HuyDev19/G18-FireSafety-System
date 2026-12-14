import { completionRate, dashboardWindows, overdueViolationWhere } from './dashboard-rules';

describe('Quy tắc Dashboard', () => {
  it.each([
    ['2026-12-31T16:59:59.999Z', '2026-12-30T17:00:00Z', '2027-01-06T17:00:00Z'],
    ['2026-12-31T17:00:00.000Z', '2026-12-31T17:00:00Z', '2027-01-07T17:00:00Z'],
  ])('đổi cửa sổ bảy ngày lúc nửa đêm Việt Nam tại %s', (moment, start, end) => {
    const { today, inSevenDays } = dashboardWindows(new Date(moment), 'month');
    expect([today, inSevenDays]).toEqual([new Date(start), new Date(end)]);
  });

  it.each([
    ['2026-12-31T16:59:59.999Z', '2026-11-30T17:00:00.000Z', '2026-12-31T17:00:00.000Z'],
    ['2026-12-31T17:00:00.000Z', '2026-12-31T17:00:00.000Z', '2027-01-31T17:00:00.000Z'],
    ['2028-02-29T16:59:59.999Z', '2028-01-31T17:00:00.000Z', '2028-02-29T17:00:00.000Z'],
  ])('tính kỳ tháng theo UTC+7 tại %s', (moment, start, end) => {
    const { from, to } = dashboardWindows(new Date(moment), 'month');
    expect([from.toISOString(), to.toISOString()]).toEqual([start, end]);
  });

  it.each([
    ['2027-03-31T16:59:59.999Z', '2026-12-31T17:00:00Z', '2027-03-31T17:00:00Z'],
    ['2027-03-31T17:00:00.000Z', '2027-03-31T17:00:00Z', '2027-06-30T17:00:00Z'],
  ])('tính ranh giới quý tại %s', (moment, start, end) => {
    const { from, to } = dashboardWindows(new Date(moment), 'quarter');
    expect([from, to]).toEqual([new Date(start), new Date(end)]);
  });

  it('trả đủ sáu tháng liên tiếp, gồm tháng hiện tại', () => {
    const { months, expiryLimit } = dashboardWindows(new Date('2026-12-31T17:00:00Z'), 'quarter');
    expect(months.map(({ month }) => month)).toEqual([
      '2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01',
    ]);
    months.slice(1).forEach(({ from }, i) => expect(from).toEqual(months[i].to));
    expect(expiryLimit).toEqual(new Date('2027-01-30T17:00:00Z'));
  });

  it('tính phần trăm và phân biệt kỳ chưa có lịch với kỳ hoàn thành 0%', () => {
    expect(completionRate(3, 4)).toBe(75);
    expect(completionRate(0, 4)).toBe(0);
    expect(completionRate(0, 0)).toBeNull();
  });

  it('tính cả OPEN và FIXING có hạn nhỏ hơn thời điểm thống kê', () => {
    const now = new Date('2026-12-14T03:00:00Z');
    expect(overdueViolationWhere(now)).toEqual({ OR: [
      { status: 'OVERDUE' },
      { status: { in: ['OPEN', 'FIXING'] }, deadline: { lt: now } },
    ] });
  });
});
