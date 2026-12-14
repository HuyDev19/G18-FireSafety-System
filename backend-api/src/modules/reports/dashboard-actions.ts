import { Prisma } from '@prisma/client';
import type { dashboardWindows } from './dashboard-rules';

export async function queryActions(
  db: Prisma.TransactionClient, facility: Prisma.FacilityWhereInput,
  now: Date, windows: ReturnType<typeof dashboardWindows>,
) {
  const activeSchedules = { in: ['PLANNED', 'IN_PROGRESS'] };
  const [approvals, acceptance, overdue, upcoming, overdueFacilities] = await Promise.all([
    db.inspection.count({ where: { facility, status: 'SUBMITTED' } }),
    db.violation.count({ where: { facility, status: 'FIXING' } }),
    db.inspectionSchedule.count({ where: { facility, OR: [
      { status: 'OVERDUE' },
      { status: activeSchedules, plannedDate: { lt: windows.today } },
    ] } }),
    db.inspectionSchedule.count({ where: { facility, status: activeSchedules,
      plannedDate: { gte: windows.today, lt: windows.inSevenDays } } }),
    db.facility.count({ where: { ...facility, status: 'ACTIVE', nextInspectionDue: { lt: now } } }),
  ]);
  return {
    pendingInspectionApprovals: { count: approvals }, pendingViolationAcceptance: { count: acceptance },
    overdueSchedules: { count: overdue }, upcomingSchedules7d: { count: upcoming },
    facilitiesOverdueInspection: { count: overdueFacilities },
  };
}
