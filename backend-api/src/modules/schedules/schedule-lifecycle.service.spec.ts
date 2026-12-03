import { BadRequestException, NotFoundException } from '@nestjs/common';
import { RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ScheduleLifecycleService } from './schedule-lifecycle.service';
import { ScheduleStatus } from './schedule-rules';

interface MockPrisma {
  inspectionSchedule: {
    findUnique: jest.Mock; updateMany: jest.Mock; update: jest.Mock;
    findFirst: jest.Mock;
  };
}

describe('ScheduleLifecycleService', () => {
  let service: ScheduleLifecycleService;
  let prisma: MockPrisma;
  let auditService: { createLog: jest.Mock };

  const actor: AuthenticatedUser = {
    id: 'actor-1', email: 'actor@pccc.gov.vn', role: RoleCode.LEADER,
    areaCode: 'ALL', fullName: 'Actor',
  };

  beforeEach(() => {
    prisma = {
      inspectionSchedule: {
        findUnique: jest.fn(), updateMany: jest.fn(), update: jest.fn(), findFirst: jest.fn(),
      },
    };
    auditService = { createLog: jest.fn().mockResolvedValue(null) };
    service = new ScheduleLifecycleService(
      prisma as unknown as PrismaService,
      auditService as unknown as AuditService,
    );
  });

  describe('syncOverdueSchedules', () => {
    it('cập nhật lịch quá hạn và trả về số lượng', async () => {
      prisma.inspectionSchedule.updateMany.mockResolvedValue({ count: 3 });
      const res = await service.syncOverdueSchedules(new Date('2026-11-27T08:00:00.000Z'));
      expect(res).toBe(3);
      expect(prisma.inspectionSchedule.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            status: { in: ['PLANNED', 'IN_PROGRESS'] },
            plannedDate: expect.objectContaining({ lt: expect.any(Date) }),
          }),
          data: { status: ScheduleStatus.OVERDUE },
        }),
      );
    });
  });

  describe('markCompleted', () => {
    it('hoàn thành lịch IN_PROGRESS -> COMPLETED', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue({
        id: 'sch-1', status: ScheduleStatus.IN_PROGRESS,
      });
      prisma.inspectionSchedule.update.mockResolvedValue({
        id: 'sch-1', status: ScheduleStatus.COMPLETED,
      });
      const res = await service.markCompleted('sch-1', actor, '127.0.0.1');
      expect(res.status).toBe(ScheduleStatus.COMPLETED);
      expect(auditService.createLog).toHaveBeenCalledTimes(1);
    });

    it('từ chối markCompleted nếu trạng thái không phải IN_PROGRESS/OVERDUE', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue({
        id: 'sch-1', status: ScheduleStatus.PLANNED,
      });
      await expect(
        service.markCompleted('sch-1', actor, '127.0.0.1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('ném NotFoundException nếu không tìm thấy lịch', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue(null);
      await expect(
        service.markCompleted('sch-1', actor, '127.0.0.1'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('findDuplicate', () => {
    it('trả về true khi có lịch trùng cùng facility và ngày', async () => {
      prisma.inspectionSchedule.findFirst.mockResolvedValue({ id: 'sch-2' });
      const res = await service.findDuplicate(
        'fac-1', new Date('2026-12-10T08:00:00.000Z'),
      );
      expect(res).toBe(true);
    });

    it('trả về false khi không có lịch trùng', async () => {
      prisma.inspectionSchedule.findFirst.mockResolvedValue(null);
      const res = await service.findDuplicate(
        'fac-1', new Date('2026-12-10T08:00:00.000Z'),
      );
      expect(res).toBe(false);
    });

    it('loại trừ chính lịch đang sửa khi excludeScheduleId được cung cấp', async () => {
      prisma.inspectionSchedule.findFirst.mockResolvedValue(null);
      await service.findDuplicate(
        'fac-1', new Date('2026-12-10T08:00:00.000Z'), 'sch-1',
      );
      expect(prisma.inspectionSchedule.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: { not: 'sch-1' },
          }),
        }),
      );
    });
  });
});
