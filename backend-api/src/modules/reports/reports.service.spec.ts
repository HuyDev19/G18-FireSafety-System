import { Reflector } from '@nestjs/core';
import { Prisma, RoleCode } from '@prisma/client';
import { validate } from 'class-validator';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import * as scopes from '../../common/utils/facility-scope.util';
import { QueryDashboardSummaryDto } from './dto/query-dashboard-summary.dto';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

const now = new Date('2026-12-14T03:00:00Z');
const districts = ['Quận 7', 'TP. Thủ Đức'];
const leaderArea = districts.join(', ');
const leader = { id: 'user', role: RoleCode.LEADER, areaCode: leaderArea, email: 'q7@example.org', fullName: 'Q7' };

function setup() {
  const db = {
    facility: { count: jest.fn().mockResolvedValue(0), groupBy: jest.fn().mockResolvedValue([]), findMany: jest.fn().mockResolvedValue([]) },
    equipment: { groupBy: jest.fn().mockResolvedValue([]) },
    violation: { groupBy: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) },
    inspection: { count: jest.fn().mockResolvedValue(0) },
    inspectionSchedule: { count: jest.fn().mockResolvedValue(0), groupBy: jest.fn().mockResolvedValue([]) },
  };
  const prisma = { $transaction: (read: (tx: typeof db) => unknown) => read(db) };
  return { db, service: new ReportsService(prisma as unknown as PrismaService) };
}

describe('ReportsService', () => {
  beforeEach(() => { jest.useFakeTimers().setSystemTime(now); });
  afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });

  it.each<[RoleCode, string | null, Prisma.FacilityWhereInput, string[] | 'ALL']>([
    [RoleCode.ADMIN, null, {}, 'ALL'],
    [RoleCode.LEADER, leaderArea, { district: { in: districts } }, districts],
    [RoleCode.INSPECTOR, leaderArea, { OR: [{ assignedInspectorId: 'user' }, { district: { in: districts } }] }, districts],
    [RoleCode.INSPECTOR, null, { assignedInspectorId: 'user' }, []],
  ])('áp dụng phạm vi %s (%s) cho mọi truy vấn', async (role, areaCode, expected, districtLabel) => {
    const { service, db } = setup();
    db.equipment.groupBy.mockResolvedValue([{ facilityId: 'x', _count: { _all: 1 }, _min: { expiresAt: now } }]);
    db.facility.findMany.mockImplementation(({ where }) => where.id
      ? [{ id: 'x', name: 'Cơ sở X', district: 'Quận 7', equipments: [{ name: 'Bình bột' }] }] : []);
    const spy = jest.spyOn(scopes, 'buildFacilityScopeWhere');
    const user = { ...leader, role, areaCode };
    const summary = await service.dashboardSummary(user);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(user);
    expect(summary.scope).toEqual({ role, districts: districtLabel });

    const site = { ...expected, deletedAt: null };
    const active = { ...site, status: 'ACTIVE' };
    const high = { ...active, riskLevel: 'HIGH' };
    expect(db.facility.groupBy.mock.calls.map(([query]) => query.where)).toEqual([active, high]);
    expect(db.facility.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: high, take: 5 }));
    expect(db.facility.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { ...site, id: { in: ['x'] } } }));
    expect(db.facility.count).toHaveBeenCalledWith({ where: { ...active, nextInspectionDue: { lt: now } } });
    for (const method of [db.equipment.groupBy, db.violation.groupBy, db.violation.count, db.inspection.count,
      db.inspectionSchedule.count, db.inspectionSchedule.groupBy]) {
      expect(method).toHaveBeenCalled();
      for (const [query] of method.mock.calls) expect(query.where.facility).toEqual(site);
    }
  });

  it('đếm vi phạm OPEN quá hạn, loại RESOLVED và hạn đúng bằng now', async () => {
    const { service, db } = setup();
    const before = new Date(now.getTime() - 1);
    const rows = [
      { status: 'OPEN', deadline: before }, { status: 'FIXING', deadline: now },
      { status: 'OVERDUE', deadline: now }, { status: 'RESOLVED', deadline: before },
    ];
    type Clause = { status: string | { in: string[] }; deadline?: { lt: Date } };
    const matches = (row: typeof rows[number], clause: Clause) => {
      const included = typeof clause.status === 'string' ? clause.status === row.status : clause.status.in.includes(row.status);
      return included && (!clause.deadline || row.deadline < clause.deadline.lt);
    };
    db.violation.count.mockImplementation(({ where }) => {
      if (where.OR) return rows.filter(row => where.OR.some((clause: Clause) => matches(row, clause))).length;
      if (where.status) return rows.filter(row => matches(row, where)).length;
      return 0;
    });
    db.violation.groupBy.mockImplementation(({ where }) => [{
      severity: 'MAJOR', _count: { _all: rows.filter(row => matches(row, where)).length },
    }]);
    const { kpis } = await service.dashboardSummary(leader);
    expect([kpis.openViolations, kpis.overdueViolations]).toEqual([3, 2]);
  });

  it('điền mức rủi ro trống và sáu tháng, trả null khi không có lịch hợp lệ', async () => {
    const { db, service } = setup();
    db.facility.groupBy.mockResolvedValueOnce([{ riskLevel: 'HIGH', _count: { _all: 3 } }]);
    const { kpis, charts } = await service.dashboardSummary(leader);
    expect(kpis).toMatchObject({ totalFacilities: 3, highRiskFacilities: 3, inspectionCompletion: { total: 0, rate: null } });
    expect(charts.violationSeverity).toEqual(['MINOR', 'MAJOR', 'CRITICAL'].map(severity => ({ severity, count: 0 })));
    expect(charts.riskDistribution).toEqual([
      { level: 'LOW', count: 0 }, { level: 'MEDIUM', count: 0 }, { level: 'HIGH', count: 3 },
    ]);
    expect(charts.monthlyTrend).toEqual(['07', '08', '09', '10', '11', '12'].map(month => ({
      month: '2026-' + month, scheduled: 0, completed: 0, violations: 0,
    })));
  });

  it('tính tỷ lệ theo cả quý và giữ lịch hủy trong tổng lịch xu hướng', async () => {
    const { db, service } = setup();
    db.inspectionSchedule.groupBy.mockResolvedValue([
      { status: 'PLANNED', _count: { _all: 1 } }, { status: 'COMPLETED', _count: { _all: 3 } },
      { status: 'CANCELLED', _count: { _all: 2 } },
    ]);
    const { kpis, charts } = await service.dashboardSummary(leader, 'quarter');
    expect(kpis.inspectionCompletion).toEqual({
      period: 'quarter', from: '2026-09-30T17:00:00.000Z', to: '2026-12-31T17:00:00.000Z',
      completed: 3, total: 4, rate: 75,
    });
    expect(charts.monthlyTrend[5]).toMatchObject({ scheduled: 6, completed: 3 });
    expect(db.inspectionSchedule.groupBy).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ plannedDate: {
        gte: new Date(kpis.inspectionCompletion.from), lt: new Date(kpis.inspectionCompletion.to),
      } }),
    }));
    expect(db.equipment.groupBy).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ expiresAt: { gte: now, lte: new Date('2027-01-13T03:00:00Z') } }), take: 5,
    }));
  });

  it.each([0, 4])('đếm các mục công việc, gồm lịch qua đầu ngày và giới hạn 7 ngày (%i)', async n => {
    const { db, service } = setup();
    const start = new Date('2026-12-13T17:00:00Z');
    const end = new Date('2026-12-20T17:00:00Z');
    const site = { district: { in: districts }, deletedAt: null };
    const dates = n ? [
      { status: 'PLANNED', date: new Date(+start - 1) }, { status: 'IN_PROGRESS', date: new Date(+start - 1) },
      { status: 'OVERDUE', date: end }, { status: 'PLANNED', date: start },
      { status: 'IN_PROGRESS', date: new Date(+end - 1) }, { status: 'PLANNED', date: end },
      { status: 'CANCELLED', date: start },
    ] : [];
    db.inspectionSchedule.count.mockImplementation(({ where }) => {
      if (where.OR) {
        expect(where.OR).toEqual([{ status: 'OVERDUE' }, { status: { in: ['PLANNED', 'IN_PROGRESS'] }, plannedDate: { lt: start } }]);
        return dates.filter(r => r.status === where.OR[0].status ||
          (where.OR[1].status.in.includes(r.status) && r.date < where.OR[1].plannedDate.lt)).length;
      }
      expect(where.plannedDate).toEqual({ gte: start, lt: end });
      expect(where.status.in).toEqual(['PLANNED', 'IN_PROGRESS']);
      return dates.filter(r => where.status.in.includes(r.status) && r.date >= where.plannedDate.gte && r.date < where.plannedDate.lt).length;
    });
    db.inspection.count.mockResolvedValue(n);
    db.violation.count.mockImplementation(({ where }) => where.status === 'FIXING' ? n : 0);
    db.facility.count.mockResolvedValue(n);
    const result = await service.dashboardSummary(leader);
    expect(db.inspection.count).toHaveBeenCalledWith({ where: { facility: site, status: 'SUBMITTED' } });
    expect(db.violation.count).toHaveBeenCalledWith({ where: { facility: site, status: 'FIXING' } });
    expect(db.facility.count).toHaveBeenCalledWith({ where: { ...site, status: 'ACTIVE', nextInspectionDue: { lt: now } } });
    expect(result.generatedAt).toBe(now.toISOString());
    expect(result.actions).toEqual({ pendingInspectionApprovals: { count: n }, pendingViolationAcceptance: { count: n },
      overdueSchedules: { count: n ? 3 : 0 }, upcomingSchedules7d: { count: n ? 2 : 0 }, facilitiesOverdueInspection: { count: n } });
  });

  it('phân bố mức độ khớp KPI và từ chối mức lạ', async () => {
    const { db, service } = setup();
    const groups = [{ severity: 'MAJOR', _count: { _all: 2 } }, { severity: 'CRITICAL', _count: { _all: 1 } }];
    db.violation.groupBy.mockResolvedValueOnce(groups);
    const result = await service.dashboardSummary(leader);
    expect(db.violation.groupBy).toHaveBeenCalledWith(expect.objectContaining({
      by: ['severity'], where: expect.objectContaining({ status: { in: ['OPEN', 'FIXING', 'OVERDUE'] } }),
    }));
    expect(result.charts.violationSeverity.map(r => r.count)).toEqual([0, 2, 1]);
    expect(result.charts.violationSeverity.reduce((s, r) => s + r.count, 0)).toBe(result.kpis.openViolations);
    db.violation.groupBy.mockResolvedValueOnce([{ severity: 'UNKNOWN', _count: { _all: 1 } }]);
    await expect(service.dashboardSummary(leader)).rejects.toThrow('UNKNOWN');
  });

  it('gộp thiết bị, giữ thứ tự nhóm khi cùng hạn và giới hạn ba tên mẫu', async () => {
    const { db, service } = setup();
    db.equipment.groupBy.mockResolvedValue(['a', 'b'].map(facilityId => ({
      facilityId, _count: { _all: 5 }, _min: { expiresAt: now },
    })));
    db.facility.findMany.mockImplementation(({ select }) => select.equipments
      ? ['b', 'a'].map(id => ({ id, name: id, district: 'Quận 7',
          equipments: ['X', 'Y', 'Z', 'W', 'K'].slice(0, select.equipments.take).map(name => ({ name })) })) : []);
    const { alerts } = await service.dashboardSummary(leader);
    expect(db.equipment.groupBy).toHaveBeenCalledWith(expect.objectContaining({
      by: ['facilityId'], take: 5, _count: { _all: true }, _min: { expiresAt: true },
      orderBy: [{ _min: { expiresAt: 'asc' } }, { facilityId: 'asc' }],
    }));
    expect(db.facility.findMany).toHaveBeenCalledWith(expect.objectContaining({
      select: expect.objectContaining({ equipments: expect.objectContaining({
        take: 3, orderBy: [{ expiresAt: 'asc' }, { id: 'asc' }], where: { expiresAt: { gte: now, lte: new Date('2027-01-13T03:00:00Z') } },
      }) }),
    }));
    expect(alerts.expiringEquipments).toEqual(['a', 'b'].map(id => ({
      facilityId: id, facilityName: id, district: 'Quận 7', equipmentCount: 5, earliestExpiresAt: now.toISOString(), sampleNames: ['X','Y','Z'],
    })));
  });

  it('chỉ cho phép ba vai trò nội bộ và kỳ tháng hoặc quý', async () => {
    expect(new Reflector().get(ROLES_KEY, ReportsController.prototype.dashboardSummary)).toEqual([
      RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR,
    ]);
    const dto = new QueryDashboardSummaryDto();
    expect(dto.period).toBe('month');
    expect(await validate(Object.assign(dto, { period: 'year' }))).toHaveLength(1);
  });
});
