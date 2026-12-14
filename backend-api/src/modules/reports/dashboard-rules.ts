import type { Prisma } from '@prisma/client';

export type DashboardPeriod = 'month' | 'quarter';

const DAY_MS = 24 * 60 * 60 * 1000;
// Asia/Ho_Chi_Minh uses UTC+7 year-round. Ranges include from and exclude to.
const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000;

function localMonthWindow(year: number, month: number, length = 1) {
  const first = Date.UTC(year, month, 1);
  return {
    month: new Date(first).toISOString().slice(0, 7),
    from: new Date(first - VIETNAM_OFFSET_MS),
    to: new Date(Date.UTC(year, month + length, 1) - VIETNAM_OFFSET_MS),
  };
}

export function dashboardWindows(now: Date, period: DashboardPeriod) {
  const local = new Date(now.getTime() + VIETNAM_OFFSET_MS);
  const year = local.getUTCFullYear();
  const month = local.getUTCMonth();
  const length = period === 'quarter' ? 3 : 1;
  const { from, to } = localMonthWindow(year, month - month % length, length);
  return {
    from, to,
    today: new Date(Date.UTC(year, month, local.getUTCDate()) - VIETNAM_OFFSET_MS),
    inSevenDays: new Date(Date.UTC(year, month, local.getUTCDate() + 7) - VIETNAM_OFFSET_MS),
    months: Array.from({ length: 6 }, (_, index) => localMonthWindow(year, month - 5 + index)),
    expiryLimit: new Date(now.getTime() + 30 * DAY_MS),
  };
}

export function completionRate(completed: number, total: number): number | null {
  return total === 0 ? null : completed * 100 / total;
}

export const OPEN_STATUSES = ['OPEN', 'FIXING', 'OVERDUE'];

export function overdueViolationWhere(now: Date): Prisma.ViolationWhereInput {
  return {
    OR: [
      { status: 'OVERDUE' },
      { status: { in: ['OPEN', 'FIXING'] }, deadline: { lt: now } },
    ],
  };
}
