import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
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
  syncOverdueSchedules: jest.Mock; markCompleted: jest.Mock; findDuplicate: jest.Mock;
}

describe('SchedulesService & SchedulesController RBAC', () => {
  let service: SchedulesService;
  let prisma: MockPrisma;
  let lifecycle: MockLifecycle;
  let auditService: { createLog: jest.Mock };

  const leaderScoped = { id: 'l1', role: RoleCode.LEADER, areaCode: 'Quận 1', email: 'a@b.vn', fullName: 'A' };
  const leaderAll = { id: 'l2', role: RoleCode.LEADER, areaCode: 'ALL', email: 'b@b.vn', fullName: 'B' };
  const adminUser = { id: 'a1', role: RoleCode.ADMIN, areaCode: null, email: 'c@b.vn', fullName: 'C' };
  const inspectorUser = { id: 'i1', role: RoleCode.INSPECTOR, areaCode: 'Quận 1', email: 'd@b.vn', fullName: 'D' };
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
      markCompleted: jest.fn(), findDuplicate: jest.fn().mockResolvedValue(false),
    };
    auditService = { createLog: jest.fn().mockResolvedValue(null) };
    service = new SchedulesService(
      prisma as unknown as PrismaService,
      auditService as unknown as AuditService,
      lifecycle as unknown as ScheduleLifecycleService,
    );
  });

  const facility = (d: string) => ({ id: 'f1', code: 'CS-01', name: 'X', district: d, riskLevel: RiskLevelCode.HIGH });
  const inspMock = { id: 'i1', fullName: 'A', role: RoleCode.INSPECTOR, isActive: true };

  describe('POST /schedules (create)', () => {
    it('từ chối PERIODIC < 3 ngày làm việc', async () => {
      prisma.facility.findFirst.mockResolvedValue(facility('Quận 1'));
      prisma.user.findFirst.mockResolvedValue(inspMock);
      await expect(service.create(leaderAll, {
        facilityId: 'f1', inspectorId: 'i1', plannedDate: '2026-11-30T08:00:00.000Z',
        inspectionType: InspectionType.PERIODIC,
      }, '127.0.0.1', now)).rejects.toThrow(BadRequestException);
    });

    it('từ chối SURPRISE ngày quá khứ', async () => {
      prisma.facility.findFirst.mockResolvedValue(facility('Quận 1'));
      prisma.user.findFirst.mockResolvedValue(inspMock);
      await expect(service.create(leaderAll, {
        facilityId: 'f1', inspectorId: 'i1', plannedDate: '2026-11-26T08:00:00.000Z',
        inspectionType: InspectionType.SURPRISE,
      }, '127.0.0.1', now)).rejects.toThrow(BadRequestException);
    });

    it('cho phép SURPRISE hôm nay và ghi AuditLog', async () => {
      prisma.facility.findFirst.mockResolvedValue(facility('Quận 1'));
      prisma.user.findFirst.mockResolvedValue(inspMock);
      lifecycle.findDuplicate.mockResolvedValue(false);
      prisma.inspectionSchedule.create.mockResolvedValue({
        id: 's1', facilityId: 'f1', inspectorId: 'i1',
        plannedDate: new Date('2026-11-27T08:00:00.000Z'), inspectionType: InspectionType.SURPRISE, status: ScheduleStatus.PLANNED,
      });
      const res = await service.create(leaderAll, {
        facilityId: 'f1', inspectorId: 'i1', plannedDate: '2026-11-27T08:00:00.000Z',
        inspectionType: InspectionType.SURPRISE,
      }, '127.0.0.1', now);
      expect(res.recurrenceMonths).toBe(3);
      expect(auditService.createLog).toHaveBeenCalledTimes(1);
    });

    it('LEADER Quận 1 bị chặn tạo lịch Quận 3', async () => {
      prisma.facility.findFirst.mockResolvedValue(facility('Quận 3'));
      prisma.user.findFirst.mockResolvedValue(inspMock);
      await expect(service.create(leaderScoped, {
        facilityId: 'f1', inspectorId: 'i1', plannedDate: '2026-12-10T08:00:00.000Z',
        inspectionType: InspectionType.SURPRISE,
      }, '127.0.0.1', now)).rejects.toThrow(ForbiddenException);
    });

    it('LEADER Quận 1 có thể tạo lịch Quận 1', async () => {
      prisma.facility.findFirst.mockResolvedValue(facility('Quận 1'));
      prisma.user.findFirst.mockResolvedValue(inspMock);
      lifecycle.findDuplicate.mockResolvedValue(false);
      prisma.inspectionSchedule.create.mockResolvedValue({
        id: 's1', facilityId: 'f1', inspectorId: 'i1',
        plannedDate: new Date('2026-12-10T08:00:00.000Z'), inspectionType: InspectionType.SURPRISE, status: ScheduleStatus.PLANNED,
      });
      await service.create(leaderScoped, {
        facilityId: 'f1', inspectorId: 'i1', plannedDate: '2026-12-10T08:00:00.000Z',
        inspectionType: InspectionType.SURPRISE,
      }, '127.0.0.1', now);
      expect(prisma.inspectionSchedule.create).toHaveBeenCalledTimes(1);
    });

    it('ADMIN và LEADER ALL không bị chặn địa bàn', async () => {
      for (const u of [adminUser, leaderAll]) {
        prisma.facility.findFirst.mockResolvedValue(facility('Quận 10'));
        prisma.user.findFirst.mockResolvedValue(inspMock);
        lifecycle.findDuplicate.mockResolvedValue(false);
        prisma.inspectionSchedule.create.mockResolvedValue({
          id: 's1', facilityId: 'f1', inspectorId: 'i1',
          plannedDate: new Date('2026-12-10T08:00:00.000Z'), inspectionType: InspectionType.SURPRISE, status: ScheduleStatus.PLANNED,
        });
        await service.create(u, {
          facilityId: 'f1', inspectorId: 'i1', plannedDate: '2026-12-10T08:00:00.000Z',
          inspectionType: InspectionType.SURPRISE,
        }, '127.0.0.1', now);
      }
    });
  });

  describe('GET /schedules & GET /schedules/:id', () => {
    it('đồng bộ OVERDUE, lọc inspectorId của INSPECTOR, dùng fromDate/toDate', async () => {
      prisma.inspectionSchedule.findMany.mockResolvedValue([]);
      prisma.inspectionSchedule.count.mockResolvedValue(0);
      await service.findAll(inspectorUser, {
        inspectorId: 'other', fromDate: '2026-12-01T00:00:00.000Z', toDate: '2026-12-31', page: 1, limit: 20,
      }, now);
      expect(lifecycle.syncOverdueSchedules).toHaveBeenCalledTimes(1);
      expect(prisma.inspectionSchedule.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ inspectorId: 'i1' }) }),
      );
    });

    it('findAll LEADER Quận 1: where.facility lọc deletedAt null và district [Quận 1]', async () => {
      prisma.inspectionSchedule.findMany.mockResolvedValue([]);
      prisma.inspectionSchedule.count.mockResolvedValue(0);
      await service.findAll(leaderScoped, { page: 1, limit: 20 }, now);
      expect(prisma.inspectionSchedule.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            facility: { deletedAt: null, district: { in: ['Quận 1'] } },
          }),
        }),
      );
    });

    it('INSPECTOR xem lịch người khác -> Forbidden', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue({ id: 's2', inspectorId: 'other', facility: { district: 'Quận 1' } });
      await expect(service.findOne(inspectorUser, 's2', now)).rejects.toThrow(ForbiddenException);
    });

    it('LEADER Quận 1 xem lịch Quận 10 -> Forbidden', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue({ id: 's3', inspectorId: 'i1', facility: { district: 'Quận 10' } });
      await expect(service.findOne(leaderScoped, 's3', now)).rejects.toThrow(ForbiddenException);
    });

    it('LEADER Quận 1 xem lịch Quận 1 -> được', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue({ id: 's4', inspectorId: 'i1', facility: { district: 'Quận 1' } });
      await service.findOne(leaderScoped, 's4', now);
      expect(prisma.inspectionSchedule.findUnique).toHaveBeenCalledTimes(1);
    });
  });

  describe('PATCH /schedules/:id/status', () => {
    it('từ chối COMPLETED trực tiếp', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue({
        id: 's1', inspectorId: 'i1', status: ScheduleStatus.IN_PROGRESS,
        plannedDate: new Date('2026-12-05T08:00:00.000Z'), inspectionType: InspectionType.PERIODIC, facility: { district: 'Quận 1' },
      });
      await expect(service.updateStatus(leaderAll, 's1', { status: ScheduleStatus.COMPLETED }, '127.0.0.1', now)).rejects.toThrow(BadRequestException);
    });

    it('từ chối CANCELLED -> IN_PROGRESS', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue({
        id: 's1', inspectorId: 'i1', status: ScheduleStatus.CANCELLED,
        plannedDate: new Date('2026-12-05T08:00:00.000Z'), inspectionType: InspectionType.PERIODIC, facility: { district: 'Quận 1' },
      });
      await expect(service.updateStatus(leaderAll, 's1', { status: ScheduleStatus.IN_PROGRESS }, '127.0.0.1', now)).rejects.toThrow(BadRequestException);
    });

    it('cho phép PLANNED -> PLANNED dời ngày có rescheduleNote', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue({
        id: 's1', inspectorId: 'i1', status: ScheduleStatus.PLANNED,
        plannedDate: new Date('2026-12-05T08:00:00.000Z'), inspectionType: InspectionType.SURPRISE, facilityId: 'f1', facility: { district: 'Quận 1' },
      });
      lifecycle.findDuplicate.mockResolvedValue(false);
      prisma.inspectionSchedule.update.mockResolvedValue({ id: 's1', status: ScheduleStatus.PLANNED, plannedDate: new Date('2026-12-10T08:00:00.000Z') });
      const res = await service.updateStatus(leaderAll, 's1', {
        status: ScheduleStatus.PLANNED, plannedDate: '2026-12-10T08:00:00.000Z', rescheduleNote: 'Dời lịch',
      }, '127.0.0.1', now);
      expect(res.status).toBe(ScheduleStatus.PLANNED);
      expect(lifecycle.findDuplicate).toHaveBeenCalledWith('f1', expect.any(Date), 's1');
    });

    it('updateStatus dời ngày trùng lịch khác -> Conflict', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue({
        id: 's1', inspectorId: 'i1', status: ScheduleStatus.PLANNED,
        plannedDate: new Date('2026-12-05T08:00:00.000Z'), inspectionType: InspectionType.SURPRISE, facilityId: 'f1', facility: { district: 'Quận 1' },
      });
      lifecycle.findDuplicate.mockResolvedValue(true);
      await expect(service.updateStatus(leaderAll, 's1', {
        status: ScheduleStatus.PLANNED, plannedDate: '2026-12-10T08:00:00.000Z', rescheduleNote: 'X',
      }, '127.0.0.1', now)).rejects.toThrow(ConflictException);
      expect(lifecycle.findDuplicate).toHaveBeenCalledWith('f1', expect.any(Date), 's1');
    });

    it('từ chối dời ngày PLANNED -> PLANNED thiếu rescheduleNote', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue({
        id: 's1', inspectorId: 'i1', status: ScheduleStatus.PLANNED,
        plannedDate: new Date('2026-12-05T08:00:00.000Z'), inspectionType: InspectionType.SURPRISE, facility: { district: 'Quận 1' },
      });
      await expect(service.updateStatus(leaderAll, 's1', {
        status: ScheduleStatus.PLANNED, plannedDate: '2026-12-10T08:00:00.000Z',
      }, '127.0.0.1', now)).rejects.toThrow(BadRequestException);
    });

    it('từ chối dời PERIODIC sang ngày < 3 ngày làm việc', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue({
        id: 's1', inspectorId: 'i1', status: ScheduleStatus.PLANNED,
        plannedDate: new Date('2026-12-05T08:00:00.000Z'), inspectionType: InspectionType.PERIODIC, facility: { district: 'Quận 1' },
      });
      await expect(service.updateStatus(leaderAll, 's1', {
        status: ScheduleStatus.PLANNED, plannedDate: '2026-11-30T08:00:00.000Z', rescheduleNote: 'X',
      }, '127.0.0.1', now)).rejects.toThrow(BadRequestException);
    });

    it('OVERDUE dời ngày hợp lệ -> status thành PLANNED', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue({
        id: 's1', inspectorId: 'i1', status: ScheduleStatus.OVERDUE,
        plannedDate: new Date('2026-11-20T08:00:00.000Z'), inspectionType: InspectionType.PERIODIC, facility: { district: 'Quận 1' },
      });
      lifecycle.findDuplicate.mockResolvedValue(false);
      prisma.inspectionSchedule.update.mockResolvedValue({ id: 's1', status: ScheduleStatus.PLANNED, plannedDate: new Date('2026-12-10T08:00:00.000Z') });
      const res = await service.updateStatus(leaderAll, 's1', {
        status: ScheduleStatus.OVERDUE, plannedDate: '2026-12-10T08:00:00.000Z', rescheduleNote: 'X',
      }, '127.0.0.1', now);
      expect(res.status).toBe(ScheduleStatus.PLANNED);
    });

    it('INSPECTOR gửi plannedDate -> Forbidden', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue({
        id: 's1', inspectorId: 'i1', status: ScheduleStatus.PLANNED,
        plannedDate: new Date('2026-12-05T08:00:00.000Z'), inspectionType: InspectionType.PERIODIC, facility: { district: 'Quận 1' },
      });
      await expect(service.updateStatus(inspectorUser, 's1', {
        status: ScheduleStatus.IN_PROGRESS, plannedDate: '2026-12-10T08:00:00.000Z',
      }, '127.0.0.1', now)).rejects.toThrow(ForbiddenException);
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
