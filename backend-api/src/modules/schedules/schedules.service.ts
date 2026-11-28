import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { buildAreaFilter } from '../../common/utils/area.util';
import { AuditService } from '../audit/audit.service';
import { CreateScheduleDto } from './dto/create-schedule.dto';
import { QuerySchedulesDto } from './dto/query-schedules.dto';
import { UpdateScheduleStatusDto } from './dto/update-schedule-status.dto';
import {
  endOfUtcDay,
  getRecurrenceMonths,
  InspectionType,
  isAtLeastWorkingDaysAhead,
  MIN_NOTICE_WORKING_DAYS,
  ScheduleStatus,
  startOfUtcDay,
  suggestNextDate,
  validateStatusTransition,
} from './schedule-rules';

const SCHEDULE_INCLUDE = {
  facility: { select: { id: true, code: true, name: true, district: true, riskLevel: true } },
  inspector: { select: { id: true, fullName: true } },
} as const;

@Injectable()
export class SchedulesService {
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
   * Tạo mới lịch kiểm tra PCCC (chỉ ADMIN và LEADER).
   */
  async create(
    currentUser: AuthenticatedUser,
    dto: CreateScheduleDto,
    ipAddress?: string,
    now: Date = new Date(),
  ) {
    const facility = await this.prisma.facility.findFirst({
      where: { id: dto.facilityId, deletedAt: null },
      select: { id: true, code: true, name: true, district: true, riskLevel: true },
    });
    if (!facility) {
      throw new NotFoundException('Không tìm thấy cơ sở PCCC hoặc cơ sở đã bị xóa');
    }

    const inspector = await this.prisma.user.findFirst({
      where: { id: dto.inspectorId, deletedAt: null },
      select: { id: true, fullName: true, role: true, isActive: true },
    });
    if (!inspector || inspector.role !== RoleCode.INSPECTOR || !inspector.isActive) {
      throw new BadRequestException(
        'Cán bộ kiểm tra không tồn tại, không đúng vai trò INSPECTOR hoặc đang bị khóa',
      );
    }

    const plannedDate = new Date(dto.plannedDate);
    const inspectionType = dto.inspectionType ?? InspectionType.PERIODIC;

    if (
      inspectionType === InspectionType.PERIODIC &&
      !isAtLeastWorkingDaysAhead(plannedDate, now, MIN_NOTICE_WORKING_DAYS)
    ) {
      throw new BadRequestException(
        'Lịch kiểm tra định kỳ phải được báo trước tối thiểu 3 ngày làm việc (NĐ 105/2025 Điều 14)',
      );
    }

    const duplicate = await this.prisma.inspectionSchedule.findFirst({
      where: {
        facilityId: dto.facilityId,
        plannedDate: {
          gte: startOfUtcDay(plannedDate),
          lte: endOfUtcDay(plannedDate),
        },
        status: { notIn: [ScheduleStatus.COMPLETED, ScheduleStatus.CANCELLED] },
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictException(
        'Cơ sở đã có lịch kiểm tra chưa hoàn thành trong cùng ngày dự kiến',
      );
    }

    const created = await this.prisma.inspectionSchedule.create({
      data: {
        facilityId: dto.facilityId,
        inspectorId: dto.inspectorId,
        plannedDate,
        inspectionType,
        status: ScheduleStatus.PLANNED,
      },
      include: SCHEDULE_INCLUDE,
    });

    await this.auditService.createLog({
      userId: currentUser.id,
      action: 'CREATE',
      entity: 'INSPECTION_SCHEDULE',
      entityId: created.id,
      afterData: {
        facilityId: created.facilityId,
        inspectorId: created.inspectorId,
        plannedDate: created.plannedDate,
        inspectionType: created.inspectionType,
        status: created.status,
      },
      ipAddress,
    });

    return {
      ...created,
      recurrenceMonths: getRecurrenceMonths(facility.riskLevel),
      suggestedNextDate: suggestNextDate(plannedDate, facility.riskLevel),
    };
  }

  /**
   * Lấy danh sách lịch kiểm tra có phân trang, bộ lọc và tự động cập nhật OVERDUE.
   */
  async findAll(
    currentUser: AuthenticatedUser,
    query: QuerySchedulesDto,
    now: Date = new Date(),
  ) {
    await this.syncOverdueSchedules(now);

    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 20));
    const skip = (page - 1) * limit;

    const where: Prisma.InspectionScheduleWhereInput = {};

    if (currentUser.role === RoleCode.INSPECTOR) {
      where.inspectorId = currentUser.id;
    } else {
      if (query.inspectorId) {
        where.inspectorId = query.inspectorId;
      }
      const areaFilter = buildAreaFilter(currentUser);
      if (areaFilter.district) {
        where.facility = { district: areaFilter.district };
      }
    }

    if (query.facilityId) {
      where.facilityId = query.facilityId;
    }
    if (query.status) {
      where.status = query.status;
    }
    if (query.from || query.to) {
      where.plannedDate = {
        ...(query.from ? { gte: new Date(query.from) } : {}),
        ...(query.to ? { lte: new Date(query.to) } : {}),
      };
    }

    const [items, total] = await Promise.all([
      this.prisma.inspectionSchedule.findMany({
        where,
        skip,
        take: limit,
        orderBy: { plannedDate: 'asc' },
        include: SCHEDULE_INCLUDE,
      }),
      this.prisma.inspectionSchedule.count({ where }),
    ]);

    return {
      data: items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Xem chi tiết một lịch kiểm tra; INSPECTOR chỉ xem được lịch của chính mình.
   */
  async findOne(
    currentUser: AuthenticatedUser,
    id: string,
    now: Date = new Date(),
  ) {
    await this.syncOverdueSchedules(now);

    const schedule = await this.prisma.inspectionSchedule.findUnique({
      where: { id },
      include: SCHEDULE_INCLUDE,
    });
    if (!schedule) {
      throw new NotFoundException('Không tìm thấy lịch kiểm tra');
    }

    if (currentUser.role === RoleCode.INSPECTOR && schedule.inspectorId !== currentUser.id) {
      throw new ForbiddenException('Bạn không có quyền xem lịch kiểm tra của cán bộ khác');
    }

    return schedule;
  }

  /**
   * Cập nhật trạng thái lịch kiểm tra (không cho phép đặt trực tiếp COMPLETED).
   */
  async updateStatus(
    currentUser: AuthenticatedUser,
    id: string,
    dto: UpdateScheduleStatusDto,
    ipAddress?: string,
    now: Date = new Date(),
  ) {
    await this.syncOverdueSchedules(now);

    const existing = await this.prisma.inspectionSchedule.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException('Không tìm thấy lịch kiểm tra');
    }

    const currentStatus = existing.status as ScheduleStatus;
    if (currentUser.role === RoleCode.INSPECTOR) {
      if (existing.inspectorId !== currentUser.id) {
        throw new ForbiddenException('Bạn không có quyền cập nhật lịch kiểm tra của cán bộ khác');
      }
      if (
        dto.status !== ScheduleStatus.COMPLETED &&
        (currentStatus !== ScheduleStatus.PLANNED || dto.status !== ScheduleStatus.IN_PROGRESS)
      ) {
        throw new ForbiddenException(
          'Cán bộ kiểm tra chỉ được phép chuyển lịch của mình từ PLANNED sang IN_PROGRESS',
        );
      }
    }

    const isChangingDate =
      Boolean(dto.plannedDate) &&
      new Date(dto.plannedDate as string).getTime() !== existing.plannedDate.getTime();
    validateStatusTransition(currentStatus, dto.status, isChangingDate, dto.rescheduleNote);

    const updated = await this.prisma.inspectionSchedule.update({
      where: { id },
      data: {
        status: dto.status,
        ...(dto.plannedDate ? { plannedDate: new Date(dto.plannedDate) } : {}),
        ...(dto.rescheduleNote !== undefined ? { rescheduleNote: dto.rescheduleNote.trim() } : {}),
      },
      include: SCHEDULE_INCLUDE,
    });

    await this.auditService.createLog({
      userId: currentUser.id,
      action: 'UPDATE',
      entity: 'INSPECTION_SCHEDULE',
      entityId: updated.id,
      beforeData: {
        status: existing.status,
        plannedDate: existing.plannedDate,
        rescheduleNote: existing.rescheduleNote,
      },
      afterData: {
        status: updated.status,
        plannedDate: updated.plannedDate,
        rescheduleNote: updated.rescheduleNote,
      },
      ipAddress,
    });

    return updated;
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
