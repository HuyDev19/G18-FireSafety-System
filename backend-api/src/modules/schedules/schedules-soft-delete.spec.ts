import { NotFoundException } from '@nestjs/common';
import { RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ScheduleLifecycleService } from './schedule-lifecycle.service';
import { InspectionType, ScheduleStatus } from './schedule-rules';
import { SchedulesService } from './schedules.service';

interface MockSchedulePrisma {
  facility: { findFirst: jest.Mock };
  user: { findFirst: jest.Mock };
  inspectionSchedule: {
    findFirst: jest.Mock;
    findUnique: jest.Mock;
    findMany: jest.Mock;
    count: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    updateMany: jest.Mock;
  };
}

interface MockLifecycle {
  syncOverdueSchedules: jest.Mock;
  markCompleted: jest.Mock;
  findDuplicate: jest.Mock;
}

describe('Schedules - lọc và chặn cơ sở đã xóa mềm (BUG-QA-06)', () => {
  const deletedAt = new Date('2026-12-20T06:00:00.000Z');
  const now = new Date('2026-12-25T08:00:00.000Z');

  const adminUser: AuthenticatedUser = {
    id: 'a1',
    role: RoleCode.ADMIN,
    areaCode: null,
    email: 'admin@pccc.gov.vn',
    fullName: 'Quản trị viên',
  };
  const leaderScoped: AuthenticatedUser = {
    id: 'l1',
    role: RoleCode.LEADER,
    areaCode: 'Quận 1',
    email: 'leader.q1@pccc.gov.vn',
    fullName: 'Lãnh đạo Quận 1',
  };
  const inspectorUser: AuthenticatedUser = {
    id: 'i1',
    role: RoleCode.INSPECTOR,
    areaCode: 'Quận 1',
    email: 'canbo@pccc.gov.vn',
    fullName: 'Cán bộ Quận 1',
  };

  let prisma: MockSchedulePrisma;
  let lifecycleMock: MockLifecycle;
  let auditService: { createLog: jest.Mock };
  let service: SchedulesService;
  let lifecycleService: ScheduleLifecycleService;

  beforeEach(() => {
    prisma = {
      facility: { findFirst: jest.fn() },
      user: { findFirst: jest.fn() },
      inspectionSchedule: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    lifecycleMock = {
      syncOverdueSchedules: jest.fn().mockResolvedValue(0),
      markCompleted: jest.fn(),
      findDuplicate: jest.fn().mockResolvedValue(false),
    };
    auditService = { createLog: jest.fn().mockResolvedValue(null) };
    service = new SchedulesService(
      prisma as unknown as PrismaService,
      auditService as unknown as AuditService,
      lifecycleMock as unknown as ScheduleLifecycleService,
    );
    lifecycleService = new ScheduleLifecycleService(
      prisma as unknown as PrismaService,
      auditService as unknown as AuditService,
    );
  });

  describe('SchedulesService.findAll', () => {
    it('ADMIN: luôn lọc facility.deletedAt = null ở cả findMany và count', async () => {
      await service.findAll(adminUser, { page: 1, limit: 20 }, now);

      expect(prisma.inspectionSchedule.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ facility: { deletedAt: null } }),
        }),
      );
      expect(prisma.inspectionSchedule.count).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ facility: { deletedAt: null } }),
        }),
      );
    });

    it('LEADER theo địa bàn: kết hợp cả deletedAt = null và district.in', async () => {
      await service.findAll(leaderScoped, { page: 1, limit: 20 }, now);

      expect(prisma.inspectionSchedule.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            facility: { deletedAt: null, district: { in: ['Quận 1'] } },
          }),
        }),
      );
    });

    it('INSPECTOR: lọc inspectorId kèm facility.deletedAt = null', async () => {
      await service.findAll(inspectorUser, { page: 1, limit: 20 }, now);

      expect(prisma.inspectionSchedule.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            inspectorId: 'i1',
            facility: { deletedAt: null },
          }),
        }),
      );
    });
  });

  describe('SchedulesService.findOne', () => {
    const deletedSchedule = {
      id: 'sch-del',
      facilityId: 'fac-del',
      inspectorId: 'i-other',
      status: ScheduleStatus.PLANNED,
      facility: {
        id: 'fac-del',
        code: 'CS-DEL',
        name: 'Cơ sở đã xóa',
        district: 'Quận 10',
        deletedAt,
      },
    };

    it('cơ sở đã xóa mềm -> 404 cho ADMIN, LEADER ngoài địa bàn và INSPECTOR khác (không lộ 403)', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue(deletedSchedule);

      for (const user of [adminUser, leaderScoped, inspectorUser]) {
        await expect(service.findOne(user, 'sch-del', now)).rejects.toThrow(
          NotFoundException,
        );
      }
    });

    it('cơ sở đang hoạt động (deletedAt = null) -> trả về facility không chứa khóa deletedAt', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue({
        id: 'sch-ok',
        facilityId: 'fac-ok',
        inspectorId: 'i1',
        status: ScheduleStatus.PLANNED,
        facility: {
          id: 'fac-ok',
          code: 'CS-OK',
          name: 'Cơ sở hoạt động',
          district: 'Quận 1',
          deletedAt: null,
        },
      });

      const res = await service.findOne(adminUser, 'sch-ok', now);

      expect(res.id).toBe('sch-ok');
      expect(res.facility.code).toBe('CS-OK');
      expect('deletedAt' in res.facility).toBe(false);
    });
  });

  describe('SchedulesService.updateStatus', () => {
    it('cơ sở đã xóa mềm -> 404, không cập nhật DB và không ghi audit', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue({
        id: 'sch-del',
        facilityId: 'fac-del',
        inspectorId: 'i1',
        status: ScheduleStatus.PLANNED,
        inspectionType: InspectionType.REINSPECTION,
        plannedDate: new Date('2027-01-06T08:00:00.000Z'),
        rescheduleNote: null,
        facility: { district: 'Quận 1', deletedAt },
      });

      await expect(
        service.updateStatus(
          adminUser,
          'sch-del',
          { status: ScheduleStatus.CANCELLED, rescheduleNote: 'Hủy thử' },
          '127.0.0.1',
          now,
        ),
      ).rejects.toThrow(NotFoundException);

      expect(prisma.inspectionSchedule.update).not.toHaveBeenCalled();
      expect(auditService.createLog).not.toHaveBeenCalled();
    });
  });

  describe('ScheduleLifecycleService', () => {
    it('syncOverdueSchedules: where có facility.deletedAt = null', async () => {
      prisma.inspectionSchedule.updateMany.mockResolvedValue({ count: 2 });

      const count = await lifecycleService.syncOverdueSchedules(now);

      expect(count).toBe(2);
      expect(prisma.inspectionSchedule.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            facility: { deletedAt: null },
          }),
        }),
      );
    });

    it('markCompleted: cơ sở đã xóa mềm -> 404, không cập nhật DB và không ghi audit', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue({
        id: 'sch-del',
        status: ScheduleStatus.IN_PROGRESS,
        facility: { deletedAt },
      });

      await expect(
        lifecycleService.markCompleted('sch-del', adminUser, '127.0.0.1'),
      ).rejects.toThrow(NotFoundException);

      expect(prisma.inspectionSchedule.update).not.toHaveBeenCalled();
      expect(auditService.createLog).not.toHaveBeenCalled();
    });
  });
});
