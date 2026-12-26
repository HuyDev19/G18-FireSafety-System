import { BadRequestException } from '@nestjs/common';
import { RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ScheduleLifecycleService } from './schedule-lifecycle.service';
import {
  InspectionType,
  ScheduleStatus,
  assertRescheduleAllowed,
} from './schedule-rules';
import { SchedulesService } from './schedules.service';

const LOCKED_MSG =
  'Không thể dời ngày lịch kiểm tra đã hoàn thành hoặc đã hủy';
const PAST_DATE_MSG =
  'Ngày dự kiến mới không được sớm hơn đầu ngày hôm nay';

describe('SchedulesService - thứ tự kiểm tra dời lịch (BUG-QA-01)', () => {
  const leaderAll: AuthenticatedUser = {
    id: 'l-all',
    role: RoleCode.LEADER,
    areaCode: 'ALL',
    email: 'leader@pccc.gov.vn',
    fullName: 'Lãnh đạo toàn TP',
  };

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
    jest.setSystemTime(new Date('2026-12-28T08:00:00.000Z'));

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

  const makeExisting = (status: ScheduleStatus) => ({
    id: 'sch-1',
    facilityId: 'fac-1',
    inspectorId: 'insp-1',
    status,
    inspectionType: InspectionType.PERIODIC,
    plannedDate: new Date('2026-12-29T08:00:00.000Z'),
    rescheduleNote: null,
    facility: { district: 'Quận 1', deletedAt: null },
  });

  it('CANCELLED dời sang ngày quá khứ -> 400 đúng thông điệp khóa', async () => {
    prisma.inspectionSchedule.findUnique.mockResolvedValue(
      makeExisting(ScheduleStatus.CANCELLED),
    );

    await expect(
      service.updateStatus(leaderAll, 'sch-1', {
        status: ScheduleStatus.PLANNED,
        plannedDate: '2026-12-20T08:00:00.000Z',
        rescheduleNote: 'Dời lịch đã hủy',
      }),
    ).rejects.toThrow(new BadRequestException(LOCKED_MSG));

    expect(lifecycle.findDuplicate).not.toHaveBeenCalled();
    expect(prisma.inspectionSchedule.update).not.toHaveBeenCalled();
  });

  it('COMPLETED dời sang tương lai hợp lệ -> vẫn bị khóa đúng thông điệp', async () => {
    prisma.inspectionSchedule.findUnique.mockResolvedValue(
      makeExisting(ScheduleStatus.COMPLETED),
    );

    await expect(
      service.updateStatus(leaderAll, 'sch-1', {
        status: ScheduleStatus.PLANNED,
        plannedDate: '2027-01-06T08:00:00.000Z',
        rescheduleNote: 'Dời lịch đã hoàn thành',
      }),
    ).rejects.toThrow(new BadRequestException(LOCKED_MSG));

    expect(lifecycle.findDuplicate).not.toHaveBeenCalled();
    expect(prisma.inspectionSchedule.update).not.toHaveBeenCalled();
  });

  it('PLANNED dời sang ngày quá khứ -> vẫn báo lỗi ngày quá khứ', async () => {
    prisma.inspectionSchedule.findUnique.mockResolvedValue(
      makeExisting(ScheduleStatus.PLANNED),
    );

    await expect(
      service.updateStatus(leaderAll, 'sch-1', {
        status: ScheduleStatus.PLANNED,
        plannedDate: '2026-12-20T08:00:00.000Z',
        rescheduleNote: 'Dời nhầm về quá khứ',
      }),
    ).rejects.toThrow(new BadRequestException(PAST_DATE_MSG));

    expect(prisma.inspectionSchedule.update).not.toHaveBeenCalled();
  });

  it('assertRescheduleAllowed chặn COMPLETED/CANCELLED và cho qua trạng thái mở', () => {
    expect(() => assertRescheduleAllowed(ScheduleStatus.COMPLETED)).toThrow(
      LOCKED_MSG,
    );
    expect(() => assertRescheduleAllowed(ScheduleStatus.CANCELLED)).toThrow(
      LOCKED_MSG,
    );
    expect(() => assertRescheduleAllowed(ScheduleStatus.PLANNED)).not.toThrow();
    expect(() =>
      assertRescheduleAllowed(ScheduleStatus.IN_PROGRESS),
    ).not.toThrow();
    expect(() => assertRescheduleAllowed(ScheduleStatus.OVERDUE)).not.toThrow();
  });
});
