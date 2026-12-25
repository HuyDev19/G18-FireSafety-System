import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import {
  ScheduleStatus,
  endOfUtcDay,
  startOfUtcDay,
} from './schedule-rules';

const SCHEDULE_INCLUDE = {
  facility: { select: { id: true, code: true, name: true, district: true, riskLevel: true } },
  inspector: { select: { id: true, fullName: true } },
} as const;

@Injectable()
export class ScheduleLifecycleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async syncOverdueSchedules(now: Date = new Date()): Promise<number> {
    const todayStart = startOfUtcDay(now);
    const result = await this.prisma.inspectionSchedule.updateMany({
      where: {
        status: { in: [ScheduleStatus.PLANNED, ScheduleStatus.IN_PROGRESS] },
        plannedDate: { lt: todayStart },
        facility: { deletedAt: null },
      },
      data: { status: ScheduleStatus.OVERDUE },
    });
    return result.count;
  }

  async markCompleted(
    scheduleId: string,
    actor: AuthenticatedUser,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.inspectionSchedule.findUnique({
      where: { id: scheduleId },
      include: { facility: { select: { deletedAt: true } } },
    });
    if (!existing || existing.facility?.deletedAt) {
      throw new NotFoundException('Không tìm thấy lịch kiểm tra');
    }

    if (
      existing.status !== ScheduleStatus.IN_PROGRESS &&
      existing.status !== ScheduleStatus.OVERDUE
    ) {
      throw new BadRequestException(
        'Chỉ có thể hoàn thành lịch kiểm tra đang ở trạng thái IN_PROGRESS hoặc OVERDUE',
      );
    }

    const updated = await this.prisma.inspectionSchedule.update({
      where: { id: scheduleId },
      data: { status: ScheduleStatus.COMPLETED },
      include: SCHEDULE_INCLUDE,
    });

    await this.auditService.createLog({
      userId: actor.id,
      action: 'APPROVE',
      entity: 'INSPECTION_SCHEDULE',
      entityId: updated.id,
      beforeData: { status: existing.status },
      afterData: { status: updated.status },
      ipAddress,
    });

    return updated;
  }

  async findDuplicate(
    facilityId: string,
    plannedDate: Date,
    excludeScheduleId?: string,
  ): Promise<boolean> {
    const where: Prisma.InspectionScheduleWhereInput = {
      facilityId,
      plannedDate: {
        gte: startOfUtcDay(plannedDate),
        lte: endOfUtcDay(plannedDate),
      },
      status: { notIn: [ScheduleStatus.COMPLETED, ScheduleStatus.CANCELLED] },
    };
    if (excludeScheduleId) {
      where.id = { not: excludeScheduleId };
    }
    const existing = await this.prisma.inspectionSchedule.findFirst({
      where,
      select: { id: true },
    });
    return !!existing;
  }
}
