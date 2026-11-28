import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RiskLevelCode, RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { InspectionType, ScheduleStatus } from './schedule-rules';
import { SchedulesController } from './schedules.controller';
import { SchedulesService } from './schedules.service';

interface MockPrisma {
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

describe('SchedulesService & SchedulesController RBAC', () => {
  let service: SchedulesService;
  let prisma: MockPrisma;
  let auditService: { createLog: jest.Mock };

  const leaderUser: AuthenticatedUser = {
    id: 'leader-1',
    email: 'lanhdao@pccc.gov.vn',
    role: RoleCode.LEADER,
    areaCode: 'ALL',
    fullName: 'Lãnh đạo PCCC',
  };

  const inspectorUser: AuthenticatedUser = {
    id: 'inspector-1',
    email: 'canbo@pccc.gov.vn',
    role: RoleCode.INSPECTOR,
    areaCode: 'Quận 1',
    fullName: 'Cán bộ Kiểm tra',
  };

  const now = new Date('2026-11-27T08:00:00.000Z'); // Thứ 6

  beforeEach(() => {
    prisma = {
      facility: { findFirst: jest.fn() },
      user: { findFirst: jest.fn() },
      inspectionSchedule: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    auditService = { createLog: jest.fn().mockResolvedValue(null) };
    service = new SchedulesService(
      prisma as unknown as PrismaService,
      auditService as unknown as AuditService,
    );
  });

  describe('POST /schedules (create)', () => {
    const facilityMock = {
      id: 'fac-1',
      code: 'CS-01',
      name: 'Cơ sở Mẫu',
      district: 'Quận 1',
      riskLevel: RiskLevelCode.HIGH,
    };

    const inspectorMock = {
      id: 'inspector-1',
      fullName: 'Cán bộ A',
      role: RoleCode.INSPECTOR,
      isActive: true,
    };

    it('từ chối tạo lịch PERIODIC nếu nhỏ hơn 3 ngày làm việc', async () => {
      prisma.facility.findFirst.mockResolvedValue(facilityMock);
      prisma.user.findFirst.mockResolvedValue(inspectorMock);

      await expect(
        service.create(
          leaderUser,
          {
            facilityId: 'fac-1',
            inspectorId: 'inspector-1',
            plannedDate: '2026-11-30T08:00:00.000Z', // Thứ 2 (chỉ 1 ngày làm việc)
            inspectionType: InspectionType.PERIODIC,
          },
          '127.0.0.1',
          now,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('cho phép tạo lịch SURPRISE dưới 3 ngày làm việc và ghi AuditLog', async () => {
      prisma.facility.findFirst.mockResolvedValue(facilityMock);
      prisma.user.findFirst.mockResolvedValue(inspectorMock);
      prisma.inspectionSchedule.findFirst.mockResolvedValue(null);
      prisma.inspectionSchedule.create.mockResolvedValue({
        id: 'sch-1',
        facilityId: 'fac-1',
        inspectorId: 'inspector-1',
        plannedDate: new Date('2026-11-30T08:00:00.000Z'),
        inspectionType: InspectionType.SURPRISE,
        status: ScheduleStatus.PLANNED,
      });

      const res = await service.create(
        leaderUser,
        {
          facilityId: 'fac-1',
          inspectorId: 'inspector-1',
          plannedDate: '2026-11-30T08:00:00.000Z',
          inspectionType: InspectionType.SURPRISE,
        },
        '127.0.0.1',
        now,
      );

      expect(res.recurrenceMonths).toBe(3);
      expect(auditService.createLog).toHaveBeenCalledTimes(1);
    });
  });

  describe('GET /schedules & GET /schedules/:id (phạm vi & OVERDUE)', () => {
    it('tự động đồng bộ OVERDUE và ép lọc inspectorId của chính INSPECTOR', async () => {
      prisma.inspectionSchedule.findMany.mockResolvedValue([]);
      prisma.inspectionSchedule.count.mockResolvedValue(0);

      await service.findAll(
        inspectorUser,
        { inspectorId: 'other-inspector', page: 1, limit: 20 },
        now,
      );

      expect(prisma.inspectionSchedule.updateMany).toHaveBeenCalledTimes(1);
      expect(prisma.inspectionSchedule.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ inspectorId: 'inspector-1' }),
        }),
      );
    });

    it('INSPECTOR xem lịch của cán bộ khác -> ném ForbiddenException', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue({
        id: 'sch-2',
        inspectorId: 'other-inspector',
      });

      await expect(service.findOne(inspectorUser, 'sch-2', now)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('PATCH /schedules/:id/status', () => {
    it('từ chối đặt trực tiếp COMPLETED qua PATCH', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue({
        id: 'sch-1',
        inspectorId: 'inspector-1',
        status: ScheduleStatus.IN_PROGRESS,
        plannedDate: new Date('2026-12-05T08:00:00.000Z'),
      });

      await expect(
        service.updateStatus(
          leaderUser,
          'sch-1',
          { status: ScheduleStatus.COMPLETED },
          '127.0.0.1',
          now,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('từ chối chuyển trạng thái không hợp lệ (CANCELLED -> IN_PROGRESS)', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue({
        id: 'sch-1',
        inspectorId: 'inspector-1',
        status: ScheduleStatus.CANCELLED,
        plannedDate: new Date('2026-12-05T08:00:00.000Z'),
      });

      await expect(
        service.updateStatus(
          leaderUser,
          'sch-1',
          { status: ScheduleStatus.IN_PROGRESS },
          '127.0.0.1',
          now,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('RBAC Metadata trên SchedulesController', () => {
    it('POST /schedules chỉ cho phép ADMIN và LEADER', () => {
      const reflector = new Reflector();
      const roles = reflector.get<RoleCode[]>(ROLES_KEY, SchedulesController.prototype.create);
      expect(roles).toEqual([RoleCode.ADMIN, RoleCode.LEADER]);
    });
  });
});
