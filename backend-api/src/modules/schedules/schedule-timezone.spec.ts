import { BadRequestException } from '@nestjs/common';
import { RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ScheduleLifecycleService } from './schedule-lifecycle.service';
import {
  InspectionType,
  ScheduleStatus,
  VIETNAM_HOLIDAYS_2026_2027,
  endOfVnDay,
  getVnDayOfWeek,
  isWorkingDay,
  startOfNextVnDay,
  startOfVnDay,
  toVnDateKey,
} from './schedule-rules';
import { SchedulesService } from './schedules.service';

describe('Múi giờ Việt Nam Asia/Ho_Chi_Minh cho lịch kiểm tra (BUG-QA-07)', () => {
  describe('Các hàm thuần múi giờ VN', () => {
    it('toVnDateKey phân ranh chính xác quanh 17:00 UTC (00:00 giờ VN)', () => {
      expect(toVnDateKey(new Date('2026-12-25T18:00:00Z'))).toBe('2026-12-26');
      expect(toVnDateKey(new Date('2026-12-25T16:59:59Z'))).toBe('2026-12-25');
    });

    it('startOfVnDay, endOfVnDay, startOfNextVnDay và getVnDayOfWeek đúng UTC+7', () => {
      const sample = new Date('2026-12-26T10:00:00Z');
      expect(startOfVnDay(sample).toISOString()).toBe('2026-12-25T17:00:00.000Z');
      expect(endOfVnDay(sample).toISOString()).toBe('2026-12-26T16:59:59.999Z');
      expect(startOfNextVnDay(sample).toISOString()).toBe(
        '2026-12-26T17:00:00.000Z',
      );
      expect(getVnDayOfWeek(new Date('2026-12-25T18:00:00Z'))).toBe(6);
      expect(getVnDayOfWeek(new Date('2026-12-28T00:00:00Z'))).toBe(1);
    });

    it('isWorkingDay chặn 01:00 Thứ Bảy giờ VN (2026-12-25T18:00:00Z)', () => {
      expect(isWorkingDay(new Date('2026-12-25T18:00:00Z'))).toBe(false);
    });

    it('isWorkingDay chặn 03:00 ngày lễ 01/01/2027 giờ VN (2026-12-31T20:00:00Z)', () => {
      expect(VIETNAM_HOLIDAYS_2026_2027.has('2027-01-01')).toBe(true);
      expect(isWorkingDay(new Date('2026-12-31T20:00:00Z'))).toBe(false);
    });

    it('isWorkingDay cho phép Thứ Hai 2026-12-28T00:00:00Z (07:00 giờ VN)', () => {
      expect(isWorkingDay(new Date('2026-12-28T00:00:00Z'))).toBe(true);
    });
  });

  describe('SchedulesService.updateStatus ở 03:00 ngày 30/12 giờ VN (2026-12-29T20:00:00Z)', () => {
    const leaderAll: AuthenticatedUser = {
      id: 'l-all',
      role: RoleCode.LEADER,
      areaCode: 'ALL',
      email: 'leader@pccc.gov.vn',
      fullName: 'Lãnh đạo toàn TP',
    };
    const nowAt3AmVn = new Date('2026-12-29T20:00:00.000Z');

    let prisma: {
      inspectionSchedule: { findUnique: jest.Mock; update: jest.Mock };
    };
    let lifecycle: {
      syncOverdueSchedules: jest.Mock;
      markCompleted: jest.Mock;
      findDuplicate: jest.Mock;
    };
    let auditService: { createLog: jest.Mock };
    let service: SchedulesService;

    beforeEach(() => {
      jest.useFakeTimers();
      jest.setSystemTime(nowAt3AmVn);

      prisma = {
        inspectionSchedule: { findUnique: jest.fn(), update: jest.fn() },
      };
      lifecycle = {
        syncOverdueSchedules: jest.fn().mockResolvedValue(0),
        markCompleted: jest.fn(),
        findDuplicate: jest.fn().mockResolvedValue(false),
      };
      auditService = { createLog: jest.fn().mockResolvedValue(null) };
      service = new SchedulesService(
        prisma as unknown as PrismaService,
        auditService as unknown as AuditService,
        lifecycle as unknown as ScheduleLifecycleService,
      );
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    const makeExisting = () => ({
      id: 'sch-1',
      facilityId: 'fac-1',
      inspectorId: 'insp-1',
      status: ScheduleStatus.PLANNED,
      inspectionType: InspectionType.REINSPECTION,
      plannedDate: new Date('2027-01-05T08:00:00.000Z'),
      rescheduleNote: null,
      facility: { district: 'Quận 1', deletedAt: null },
    });

    it(
      'dời sang 2026-12-29T08:00:00Z (15:00 hôm qua giờ VN) -> 400 ngày quá khứ',
      async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue(makeExisting());

      await expect(
        service.updateStatus(
          leaderAll,
          'sch-1',
          {
            status: ScheduleStatus.PLANNED,
            plannedDate: '2026-12-29T08:00:00.000Z',
            rescheduleNote: 'Dời nhầm về hôm qua theo giờ VN',
          },
          '127.0.0.1',
          nowAt3AmVn,
        ),
      ).rejects.toThrow(
        new BadRequestException(
          'Ngày dự kiến mới không được sớm hơn đầu ngày hôm nay',
        ),
      );
      expect(prisma.inspectionSchedule.update).not.toHaveBeenCalled();
    });

    it('dời sang 2026-12-30T08:00:00Z (hôm nay theo giờ VN) -> hợp lệ', async () => {
      const existing = makeExisting();
      prisma.inspectionSchedule.findUnique.mockResolvedValue(existing);
      prisma.inspectionSchedule.update.mockResolvedValue({
        ...existing,
        plannedDate: new Date('2026-12-30T08:00:00.000Z'),
        rescheduleNote: 'Dời sang hôm nay theo giờ VN',
      });

      const res = await service.updateStatus(
        leaderAll,
        'sch-1',
        {
          status: ScheduleStatus.PLANNED,
          plannedDate: '2026-12-30T08:00:00.000Z',
          rescheduleNote: 'Dời sang hôm nay theo giờ VN',
        },
        '127.0.0.1',
        nowAt3AmVn,
      );

      expect(res.status).toBe(ScheduleStatus.PLANNED);
      expect(prisma.inspectionSchedule.update).toHaveBeenCalledTimes(1);
    });
  });
});
