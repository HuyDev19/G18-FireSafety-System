import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { ScheduleStatus, startOfUtcDay } from './schedule-rules';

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

  /**
   * Tự động chuyển các lịch PLANNED hoặc IN_PROGRESS đã quá hạn sang OVERDUE.
   */
  async syncOverdueSchedules(now: Date = new Date()): Promise<number> {
    const todayStart = startOfUtcDay(now);
    const result = await this.prisma.inspectionSchedule.updateMany({
      where: {
        status: { in: [ScheduleStatus.PLANNED, ScheduleStatus.IN_PROGRESS] },
        plannedDate: { lt: todayStart },
      },
      data: { status: ScheduleStatus.OVERDUE },
    });
    return result.count;
  }

  /**
   * Đánh dấu lịch COMPLETED khi Lãnh đạo duyệt biên bản kiểm tra (dành cho module inspections).
   */
  async markCompleted(
    scheduleId: string,
    actor: AuthenticatedUser,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.inspectionSchedule.findUnique({
      where: { id: scheduleId },
    });
    if (!existing) {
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
}
