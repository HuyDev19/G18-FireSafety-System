import { BadRequestException } from '@nestjs/common';
import { RiskLevelCode, RoleCode } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ScheduleLifecycleService } from './schedule-lifecycle.service';
import { InspectionType, ScheduleStatus } from './schedule-rules';
import { SchedulesService } from './schedules.service';

interface MockPrisma {
  facility: { findFirst: jest.Mock };
  user: { findFirst: jest.Mock };
  inspectionSchedule: {
    findMany: jest.Mock;
    count: jest.Mock;
    create: jest.Mock;
    findUnique: jest.Mock;
    update: jest.Mock;
  };
}

describe('SchedulesService - inspectionType & ngày lễ/cuối tuần', () => {
  let service: SchedulesService;
  let prisma: MockPrisma;
  let lifecycle: { syncOverdueSchedules: jest.Mock; findDuplicate: jest.Mock };
  let auditService: { createLog: jest.Mock };

  const leaderAll = {
    id: 'l2',
    role: RoleCode.LEADER,
    areaCode: 'ALL',
    email: 'b@b.vn',
    fullName: 'B',
  };
  const facilityMock = {
    id: 'f1',
    code: 'CS-01',
    name: 'Cơ sở 1',
    district: 'Quận 1',
    riskLevel: RiskLevelCode.HIGH,
  };
  const inspectorMock = {
    id: 'i1',
    fullName: 'Cán bộ A',
    role: RoleCode.INSPECTOR,
    isActive: true,
  };

  beforeEach(() => {
    prisma = {
      facility: { findFirst: jest.fn().mockResolvedValue(facilityMock) },
      user: { findFirst: jest.fn().mockResolvedValue(inspectorMock) },
      inspectionSchedule: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
      },
    };
    lifecycle = {
      syncOverdueSchedules: jest.fn().mockResolvedValue(0),
      findDuplicate: jest.fn().mockResolvedValue(false),
    };
    auditService = { createLog: jest.fn().mockResolvedValue(null) };
    service = new SchedulesService(
      prisma as unknown as PrismaService,
      auditService as unknown as AuditService,
      lifecycle as unknown as ScheduleLifecycleService,
    );
  });

  it('findAll: truyền inspectionType thì where có inspectionType', async () => {
    const now = new Date('2026-12-01T08:00:00.000Z');
    await service.findAll(
      leaderAll,
      { inspectionType: InspectionType.SURPRISE, page: 1, limit: 20 },
      now,
    );
    expect(prisma.inspectionSchedule.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ inspectionType: InspectionType.SURPRISE }),
      }),
    );
  });

  it('create: PERIODIC vào Thứ 7 -> 400', async () => {
    const now = new Date('2026-12-28T08:00:00.000Z');
    await expect(
      service.create(
        leaderAll,
        {
          facilityId: 'f1',
          inspectorId: 'i1',
          plannedDate: '2027-01-02T08:00:00.000Z',
          inspectionType: InspectionType.PERIODIC,
        },
        '127.0.0.1',
        now,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('create: PERIODIC vào ngày lễ (2027-01-01) -> 400', async () => {
    const now = new Date('2026-12-22T08:00:00.000Z');
    await expect(
      service.create(
        leaderAll,
        {
          facilityId: 'f1',
          inspectorId: 'i1',
          plannedDate: '2027-01-01T08:00:00.000Z',
          inspectionType: InspectionType.PERIODIC,
        },
        '127.0.0.1',
        now,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('create: PERIODIC ngày làm việc -> thành công', async () => {
    const now = new Date('2026-12-28T08:00:00.000Z');
    const planned = '2027-01-05T08:00:00.000Z';
    prisma.inspectionSchedule.create.mockResolvedValue({
      id: 's1',
      facilityId: 'f1',
      inspectorId: 'i1',
      plannedDate: new Date(planned),
      inspectionType: InspectionType.PERIODIC,
      status: ScheduleStatus.PLANNED,
    });
    const res = await service.create(
      leaderAll,
      {
        facilityId: 'f1',
        inspectorId: 'i1',
        plannedDate: planned,
        inspectionType: InspectionType.PERIODIC,
      },
      '127.0.0.1',
      now,
    );
    expect(res.status).toBe(ScheduleStatus.PLANNED);
  });

  it('create: SURPRISE vào Thứ 7 -> thành công', async () => {
    const now = new Date('2026-12-28T08:00:00.000Z');
    const saturday = '2027-01-02T08:00:00.000Z';
    prisma.inspectionSchedule.create.mockResolvedValue({
      id: 's2',
      facilityId: 'f1',
      inspectorId: 'i1',
      plannedDate: new Date(saturday),
      inspectionType: InspectionType.SURPRISE,
      status: ScheduleStatus.PLANNED,
    });
    const res = await service.create(
      leaderAll,
      {
        facilityId: 'f1',
        inspectorId: 'i1',
        plannedDate: saturday,
        inspectionType: InspectionType.SURPRISE,
      },
      '127.0.0.1',
      now,
    );
    expect(res.inspectionType).toBe(InspectionType.SURPRISE);
  });

  it('updateStatus: PERIODIC dời sang Thứ 7 -> 400, không gọi update', async () => {
    const now = new Date('2026-12-28T08:00:00.000Z');
    prisma.inspectionSchedule.findUnique.mockResolvedValue({
      id: 's1', inspectorId: 'i1', status: ScheduleStatus.PLANNED,
      plannedDate: new Date('2026-12-05T08:00:00.000Z'), inspectionType: InspectionType.PERIODIC,
      facilityId: 'f1', facility: { district: 'Quận 1' },
    });
    await expect(
      service.updateStatus(
        leaderAll, 's1',
        { status: ScheduleStatus.PLANNED, plannedDate: '2027-01-02T08:00:00.000Z', rescheduleNote: 'Dời lịch' },
        '127.0.0.1', now,
      ),
    ).rejects.toThrow('Lịch kiểm tra định kỳ không được đặt vào cuối tuần hoặc ngày lễ');
    expect(prisma.inspectionSchedule.update).not.toHaveBeenCalled();
  });

  it('updateStatus: PERIODIC dời sang ngày lễ 2027-01-01 -> 400', async () => {
    const now = new Date('2026-12-22T08:00:00.000Z');
    prisma.inspectionSchedule.findUnique.mockResolvedValue({
      id: 's1', inspectorId: 'i1', status: ScheduleStatus.PLANNED,
      plannedDate: new Date('2026-12-05T08:00:00.000Z'), inspectionType: InspectionType.PERIODIC,
      facilityId: 'f1', facility: { district: 'Quận 1' },
    });
    await expect(
      service.updateStatus(
        leaderAll, 's1',
        { status: ScheduleStatus.PLANNED, plannedDate: '2027-01-01T08:00:00.000Z', rescheduleNote: 'Dời lịch' },
        '127.0.0.1', now,
      ),
    ).rejects.toThrow('Lịch kiểm tra định kỳ không được đặt vào cuối tuần hoặc ngày lễ');
    expect(prisma.inspectionSchedule.update).not.toHaveBeenCalled();
  });

  it('updateStatus: PERIODIC dời sang ngày làm việc đủ báo trước -> thành công', async () => {
    const now = new Date('2026-12-28T08:00:00.000Z');
    prisma.inspectionSchedule.findUnique.mockResolvedValue({
      id: 's1', inspectorId: 'i1', status: ScheduleStatus.PLANNED,
      plannedDate: new Date('2026-12-05T08:00:00.000Z'), inspectionType: InspectionType.PERIODIC,
      facilityId: 'f1', facility: { district: 'Quận 1' },
    });
    lifecycle.findDuplicate.mockResolvedValue(false);
    prisma.inspectionSchedule.update.mockResolvedValue({
      id: 's1', status: ScheduleStatus.PLANNED, plannedDate: new Date('2027-01-05T08:00:00.000Z'),
    });
    const res = await service.updateStatus(
      leaderAll, 's1',
      { status: ScheduleStatus.PLANNED, plannedDate: '2027-01-05T08:00:00.000Z', rescheduleNote: 'Dời lịch' },
      '127.0.0.1', now,
    );
    expect(res.status).toBe(ScheduleStatus.PLANNED);
  });

  it('updateStatus: SURPRISE dời sang Thứ 7 -> thành công', async () => {
    const now = new Date('2026-12-28T08:00:00.000Z');
    prisma.inspectionSchedule.findUnique.mockResolvedValue({
      id: 's1', inspectorId: 'i1', status: ScheduleStatus.PLANNED,
      plannedDate: new Date('2026-12-05T08:00:00.000Z'), inspectionType: InspectionType.SURPRISE,
      facilityId: 'f1', facility: { district: 'Quận 1' },
    });
    lifecycle.findDuplicate.mockResolvedValue(false);
    prisma.inspectionSchedule.update.mockResolvedValue({
      id: 's1', status: ScheduleStatus.PLANNED, plannedDate: new Date('2027-01-02T08:00:00.000Z'), inspectionType: InspectionType.SURPRISE,
    });
    const res = await service.updateStatus(
      leaderAll, 's1',
      { status: ScheduleStatus.PLANNED, plannedDate: '2027-01-02T08:00:00.000Z', rescheduleNote: 'Dời lịch' },
      '127.0.0.1', now,
    );
    expect(res.inspectionType).toBe(InspectionType.SURPRISE);
  });
});
