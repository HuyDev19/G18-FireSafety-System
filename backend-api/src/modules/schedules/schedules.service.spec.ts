import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RiskLevelCode, RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ScheduleLifecycleService } from './schedule-lifecycle.service';
import { InspectionType, ScheduleStatus } from './schedule-rules';
import { SchedulesController } from './schedules.controller';
import { SchedulesService } from './schedules.service';

interface MockPrisma {
  facility: { findFirst: jest.Mock };
  user: { findFirst: jest.Mock };
  inspectionSchedule: {
    findFirst: jest.Mock; findUnique: jest.Mock; findMany: jest.Mock;
    count: jest.Mock; create: jest.Mock; update: jest.Mock; updateMany: jest.Mock;
  };
}
interface MockLifecycle {
  syncOverdueSchedules: jest.Mock; markCompleted: jest.Mock;
}

describe('SchedulesService & SchedulesController RBAC', () => {
  let service: SchedulesService;
  let prisma: MockPrisma;
  let lifecycle: MockLifecycle;
  let auditService: { createLog: jest.Mock };

  const leaderUser: AuthenticatedUser = {
    id: 'leader-1', email: 'lanhdao@pccc.gov.vn', role: RoleCode.LEADER,
    areaCode: 'ALL', fullName: 'Lãnh đạo PCCC',
  };
  const inspectorUser: AuthenticatedUser = {
    id: 'inspector-1', email: 'canbo@pccc.gov.vn', role: RoleCode.INSPECTOR,
    areaCode: 'Quận 1', fullName: 'Cán bộ Kiểm tra',
  };
  const now = new Date('2026-11-27T08:00:00.000Z');

  beforeEach(() => {
    prisma = {
      facility: { findFirst: jest.fn() },
      user: { findFirst: jest.fn() },
      inspectionSchedule: {
        findFirst: jest.fn(), findUnique: jest.fn(), findMany: jest.fn(),
        count: jest.fn(), create: jest.fn(), update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    lifecycle = {
      syncOverdueSchedules: jest.fn().mockResolvedValue(0),
      markCompleted: jest.fn(),
    };
    auditService = { createLog: jest.fn().mockResolvedValue(null) };
    service = new SchedulesService(
      prisma as unknown as PrismaService,
      auditService as unknown as AuditService,
      lifecycle as unknown as ScheduleLifecycleService,
    );
  });

  describe('POST /schedules (create)', () => {
    const facilityMock = { id: 'fac-1', code: 'CS-01', name: 'Cơ sở Mẫu',
      district: 'Quận 1', riskLevel: RiskLevelCode.HIGH };
    const inspectorMock = { id: 'inspector-1', fullName: 'Cán bộ A',
      role: RoleCode.INSPECTOR, isActive: true };

    it('từ chối PERIODIC < 3 ngày làm việc', async () => {
      prisma.facility.findFirst.mockResolvedValue(facilityMock);
      prisma.user.findFirst.mockResolvedValue(inspectorMock);
      await expect(
        service.create(leaderUser, {
          facilityId: 'fac-1', inspectorId: 'inspector-1',
          plannedDate: '2026-11-30T08:00:00.000Z', inspectionType: InspectionType.PERIODIC,
        }, '127.0.0.1', now),
      ).rejects.toThrow(BadRequestException);
    });

    it('cho phép SURPRISE < 3 ngày và ghi AuditLog', async () => {
      prisma.facility.findFirst.mockResolvedValue(facilityMock);
      prisma.user.findFirst.mockResolvedValue(inspectorMock);
      prisma.inspectionSchedule.findFirst.mockResolvedValue(null);
      prisma.inspectionSchedule.create.mockResolvedValue({
        id: 'sch-1', facilityId: 'fac-1', inspectorId: 'inspector-1',
        plannedDate: new Date('2026-11-30T08:00:00.000Z'),
        inspectionType: InspectionType.SURPRISE, status: ScheduleStatus.PLANNED,
      });
      const res = await service.create(leaderUser, {
        facilityId: 'fac-1', inspectorId: 'inspector-1',
        plannedDate: '2026-11-30T08:00:00.000Z', inspectionType: InspectionType.SURPRISE,
      }, '127.0.0.1', now);
      expect(res.recurrenceMonths).toBe(3);
      expect(auditService.createLog).toHaveBeenCalledTimes(1);
    });
  });

  describe('GET /schedules & GET /schedules/:id', () => {
    it('đồng bộ OVERDUE, lọc inspectorId của INSPECTOR, dùng fromDate/toDate', async () => {
      prisma.inspectionSchedule.findMany.mockResolvedValue([]);
      prisma.inspectionSchedule.count.mockResolvedValue(0);
      await service.findAll(inspectorUser, {
        inspectorId: 'other-inspector',
        fromDate: '2026-12-01T00:00:00.000Z', toDate: '2026-12-31',
        page: 1, limit: 20,
      }, now);
      expect(lifecycle.syncOverdueSchedules).toHaveBeenCalledTimes(1);
      expect(prisma.inspectionSchedule.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            inspectorId: 'inspector-1',
            plannedDate: expect.objectContaining({
              gte: expect.any(Date), lte: expect.any(Date),
            }),
          }),
        }),
      );
    });

    it('INSPECTOR xem lịch người khác -> Forbidden', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue({
        id: 'sch-2', inspectorId: 'other-inspector',
      });
      await expect(service.findOne(inspectorUser, 'sch-2', now)).rejects.toThrow(ForbiddenException);
    });
  });

  describe('PATCH /schedules/:id/status', () => {
    it('từ chối COMPLETED trực tiếp', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue({
        id: 'sch-1', inspectorId: 'inspector-1', status: ScheduleStatus.IN_PROGRESS,
        plannedDate: new Date('2026-12-05T08:00:00.000Z'),
        inspectionType: InspectionType.PERIODIC,
      });
      await expect(
        service.updateStatus(leaderUser, 'sch-1', { status: ScheduleStatus.COMPLETED }, '127.0.0.1', now),
      ).rejects.toThrow(BadRequestException);
    });

    it('từ chối CANCELLED -> IN_PROGRESS', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue({
        id: 'sch-1', inspectorId: 'inspector-1', status: ScheduleStatus.CANCELLED,
        plannedDate: new Date('2026-12-05T08:00:00.000Z'),
        inspectionType: InspectionType.PERIODIC,
      });
      await expect(
        service.updateStatus(leaderUser, 'sch-1', { status: ScheduleStatus.IN_PROGRESS }, '127.0.0.1', now),
      ).rejects.toThrow(BadRequestException);
    });

    it('cho phép PLANNED -> PLANNED dời ngày có rescheduleNote', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue({
        id: 'sch-1', inspectorId: 'inspector-1', status: ScheduleStatus.PLANNED,
        plannedDate: new Date('2026-12-05T08:00:00.000Z'), inspectionType: InspectionType.SURPRISE,
      });
      prisma.inspectionSchedule.update.mockResolvedValue({
        id: 'sch-1', status: ScheduleStatus.PLANNED,
        plannedDate: new Date('2026-12-10T08:00:00.000Z'),
      });
      const res = await service.updateStatus(leaderUser, 'sch-1', {
        status: ScheduleStatus.PLANNED, plannedDate: '2026-12-10T08:00:00.000Z',
        rescheduleNote: 'Dời lịch do cơ sở yêu cầu',
      }, '127.0.0.1', now);
      expect(res.status).toBe(ScheduleStatus.PLANNED);
      expect(auditService.createLog).toHaveBeenCalledTimes(1);
    });

    it('từ chối dời ngày PLANNED -> PLANNED thiếu rescheduleNote', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue({
        id: 'sch-1', inspectorId: 'inspector-1', status: ScheduleStatus.PLANNED,
        plannedDate: new Date('2026-12-05T08:00:00.000Z'), inspectionType: InspectionType.SURPRISE,
      });
      await expect(
        service.updateStatus(leaderUser, 'sch-1', {
          status: ScheduleStatus.PLANNED, plannedDate: '2026-12-10T08:00:00.000Z',
        }, '127.0.0.1', now),
      ).rejects.toThrow(BadRequestException);
    });

    it('từ chối dời PERIODIC sang ngày < 3 ngày làm việc', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue({
        id: 'sch-1', inspectorId: 'inspector-1', status: ScheduleStatus.PLANNED,
        plannedDate: new Date('2026-12-05T08:00:00.000Z'), inspectionType: InspectionType.PERIODIC,
      });
      await expect(
        service.updateStatus(leaderUser, 'sch-1', {
          status: ScheduleStatus.PLANNED, plannedDate: '2026-11-30T08:00:00.000Z',
          rescheduleNote: 'Dời lịch',
        }, '127.0.0.1', now),
      ).rejects.toThrow(BadRequestException);
    });

    it('OVERDUE dời ngày hợp lệ -> status thành PLANNED', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue({
        id: 'sch-1', inspectorId: 'inspector-1', status: ScheduleStatus.OVERDUE,
        plannedDate: new Date('2026-11-20T08:00:00.000Z'), inspectionType: InspectionType.PERIODIC,
      });
      prisma.inspectionSchedule.update.mockResolvedValue({
        id: 'sch-1', status: ScheduleStatus.PLANNED,
        plannedDate: new Date('2026-12-10T08:00:00.000Z'),
      });
      const res = await service.updateStatus(leaderUser, 'sch-1', {
        status: ScheduleStatus.OVERDUE, plannedDate: '2026-12-10T08:00:00.000Z',
        rescheduleNote: 'Dời lịch quá hạn',
      }, '127.0.0.1', now);
      expect(res.status).toBe(ScheduleStatus.PLANNED);
    });

    it('INSPECTOR gửi plannedDate -> Forbidden', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue({
        id: 'sch-1', inspectorId: 'inspector-1', status: ScheduleStatus.PLANNED,
        plannedDate: new Date('2026-12-05T08:00:00.000Z'), inspectionType: InspectionType.PERIODIC,
      });
      await expect(
        service.updateStatus(inspectorUser, 'sch-1', {
          status: ScheduleStatus.IN_PROGRESS, plannedDate: '2026-12-10T08:00:00.000Z',
        }, '127.0.0.1', now),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('markCompleted (delegate)', () => {
    it('gọi lifecycle.markCompleted và trả về kết quả', async () => {
      const mockResult = { id: 'sch-1', status: ScheduleStatus.COMPLETED };
      lifecycle.markCompleted.mockResolvedValue(mockResult);
      const res = await service.markCompleted('sch-1', leaderUser, '127.0.0.1');
      expect(lifecycle.markCompleted).toHaveBeenCalledWith('sch-1', leaderUser, '127.0.0.1');
      expect(res).toBe(mockResult);
    });
  });

  describe('RBAC Metadata', () => {
    it('POST /schedules chỉ ADMIN và LEADER', () => {
      const reflector = new Reflector();
      const roles = reflector.get<RoleCode[]>(ROLES_KEY, SchedulesController.prototype.create);
      expect(roles).toEqual([RoleCode.ADMIN, RoleCode.LEADER]);
    });
  });
});
