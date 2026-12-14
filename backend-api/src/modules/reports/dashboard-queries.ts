import { Prisma, RiskLevelCode } from '@prisma/client';
import { InternalServerErrorException } from '@nestjs/common';
import { queryActions } from './dashboard-actions';
import { expiringEquipmentGroups } from './dashboard-alerts';
import { ScheduleStatus } from '../schedules/schedule-rules';
import { dashboardWindows, OPEN_STATUSES, overdueViolationWhere } from './dashboard-rules';

type Db = Prisma.TransactionClient;
type Range = { from: Date; to: Date };

function dateFilter(range: Range) {
  return { gte: range.from, lt: range.to };
}

async function scheduleCounts(db: Db, facility: Prisma.FacilityWhereInput, range: Range) {
  const groups = await db.inspectionSchedule.groupBy({
    by: ['status'], where: { facility, plannedDate: dateFilter(range) }, _count: { _all: true },
  });
  let scheduled = 0;
  let cancelled = 0;
  let completed = 0;
  for (const { status, _count } of groups) {
    scheduled += _count._all;
    if (status === ScheduleStatus.CANCELLED) cancelled = _count._all;
    if (status === ScheduleStatus.COMPLETED) completed = _count._all;
  }
  return { scheduled, completed, total: scheduled - cancelled };
}

export async function queryDashboard(
  db: Db, scope: Prisma.FacilityWhereInput, now: Date, windows: ReturnType<typeof dashboardWindows>,
) {
  const facility = { ...scope, deletedAt: null };
  const active = { ...facility, status: 'ACTIVE' } satisfies Prisma.FacilityWhereInput;
  const high = { ...active, riskLevel: RiskLevelCode.HIGH };
  const trend = Promise.all(windows.months.map(async (range) => {
    const [counts, violations] = await Promise.all([
      scheduleCounts(db, facility, range),
      db.violation.count({ where: { facility, createdAt: dateFilter(range) } }),
    ]);
    return { month: range.month, scheduled: counts.scheduled, completed: counts.completed, violations };
  }));
  const [risks, districts, highRiskFacilities, expiringEquipments, severityGroups, overdueViolations, monthlyTrend, actions] =
    await Promise.all([
      db.facility.groupBy({ by: ['riskLevel'], where: active, _count: { _all: true } }),
      db.facility.groupBy({
        by: ['district'], where: high, _count: { district: true },
        orderBy: [{ _count: { district: 'desc' } }, { district: 'asc' }], take: 5,
      }),
      db.facility.findMany({
        where: high, orderBy: [{ riskScore: 'desc' }, { id: 'asc' }], take: 5,
        select: { id: true, code: true, name: true, district: true, riskScore: true },
      }),
      expiringEquipmentGroups(db, facility, now, windows.expiryLimit),
      db.violation.groupBy({
        by: ['severity'], where: { facility, status: { in: OPEN_STATUSES } }, _count: { _all: true },
      }),
      db.violation.count({ where: { facility, ...overdueViolationWhere(now) } }),
      trend, queryActions(db, facility, now, windows),
    ]);
  const severities = ['MINOR', 'MAJOR', 'CRITICAL'] as const;
  for (const group of severityGroups) {
    if (!severities.some(level => level === group.severity)) {
      throw new InternalServerErrorException('Mức độ vi phạm chưa được hỗ trợ: ' + group.severity);
    }
  }
  const violationSeverity = severities.map(severity => ({
    severity, count: severityGroups.find(group => group.severity === severity)?._count._all ?? 0,
  }));
  const openViolations = violationSeverity.reduce((sum, row) => sum + row.count, 0);
  const completion = await scheduleCounts(db, facility, windows);
  const riskDistribution = [RiskLevelCode.LOW, RiskLevelCode.MEDIUM, RiskLevelCode.HIGH].map(level => ({
    level, count: risks.find(row => row.riskLevel === level)?._count._all ?? 0,
  }));
  return {
    riskDistribution, monthlyTrend, completion, highRiskFacilities, openViolations, overdueViolations,
    topHighRiskDistricts: districts.map(row => ({ district: row.district, highRiskCount: row._count.district })),
    expiringEquipments, actions, violationSeverity,
  };
}
