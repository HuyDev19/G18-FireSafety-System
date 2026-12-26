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
import { ScheduleLifecycleService } from './schedule-lifecycle.service';
import { assertFacilityInScope, leaderDistrictFilter } from './schedule-scope';
import { CreateScheduleDto } from './dto/create-schedule.dto';
import { QuerySchedulesDto } from './dto/query-schedules.dto';
import { UpdateScheduleStatusDto } from './dto/update-schedule-status.dto';
import {
  assertRescheduleAllowed,
  endOfUtcDay,
  getRecurrenceMonths,
  InspectionType,
  isAtLeastWorkingDaysAhead,
  isWorkingDay,
  MIN_NOTICE_WORKING_DAYS,
  ScheduleStatus,
  startOfUtcDay,
  startOfVnDay,
  suggestNextDate,
  validateStatusTransition,
} from './schedule-rules';

const SCHEDULE_INCLUDE = {
  facility: {
    select: {
      id: true,
      code: true,
      name: true,
      district: true,
      riskLevel: true,
      facilityTypeId: true,
      address: true,
      ward: true,
      ownerName: true,
    },
  },
  inspector: { select: { id: true, fullName: true } },
} as const;

@Injectable()
export class SchedulesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly lifecycleService: ScheduleLifecycleService,
  ) { }

  async syncOverdueSchedules(now: Date = new Date()): Promise<number> {
    return this.lifecycleService.syncOverdueSchedules(now);
  }

  async create(currentUser: AuthenticatedUser, dto: CreateScheduleDto, ipAddress?: string, now: Date = new Date()) {
    const facility = await this.prisma.facility.findFirst({
      where: { id: dto.facilityId, deletedAt: null },
      select: { id: true, code: true, name: true, district: true, riskLevel: true },
    });
    if (!facility) throw new NotFoundException('Không tìm thấy cơ sở PCCC hoặc cơ sở đã bị xóa');
    assertFacilityInScope(currentUser, facility.district);
    const inspector = await this.prisma.user.findFirst({
      where: { id: dto.inspectorId, deletedAt: null },
      select: { id: true, fullName: true, role: true, isActive: true },
    });
    if (!inspector || inspector.role !== RoleCode.INSPECTOR || !inspector.isActive) {
      throw new BadRequestException('Cán bộ kiểm tra không tồn tại, không đúng vai trò INSPECTOR hoặc đang bị khóa');
    }
    const plannedDate = new Date(dto.plannedDate);
    const inspectionType = dto.inspectionType ?? InspectionType.PERIODIC;
    if (
      (inspectionType === InspectionType.SURPRISE ||
        inspectionType === InspectionType.REINSPECTION) &&
      plannedDate < startOfVnDay(now)
    ) {
      throw new BadRequestException('Ngày dự kiến không được nằm trong quá khứ');
    }
    if (
      inspectionType === InspectionType.PERIODIC &&
      !isWorkingDay(plannedDate)
    ) {
      throw new BadRequestException(
        'Lịch kiểm tra định kỳ không được đặt vào cuối tuần hoặc ngày lễ',
      );
    }
    if (
      inspectionType === InspectionType.PERIODIC &&
      !isAtLeastWorkingDaysAhead(plannedDate, now, MIN_NOTICE_WORKING_DAYS)
    ) {
      throw new BadRequestException(
        'Lịch kiểm tra định kỳ phải được báo trước tối thiểu 3 ngày làm việc ' +
        '(NĐ 105/2025 Điều 14)',
      );
    }
    const hasDuplicate = await this.lifecycleService.findDuplicate(dto.facilityId, plannedDate);
    if (hasDuplicate) throw new ConflictException('Cơ sở đã có lịch kiểm tra chưa hoàn thành trong cùng ngày dự kiến');
    const created = await this.prisma.inspectionSchedule.create({
      data: { facilityId: dto.facilityId, inspectorId: dto.inspectorId, plannedDate, inspectionType, status: ScheduleStatus.PLANNED },
      include: SCHEDULE_INCLUDE,
    });
    await this.auditService.createLog({ userId: currentUser.id, action: 'CREATE', entity: 'INSPECTION_SCHEDULE', entityId: created.id, afterData: { facilityId: created.facilityId, inspectorId: created.inspectorId, plannedDate: created.plannedDate, inspectionType: created.inspectionType, status: created.status }, ipAddress });
    return { ...created, recurrenceMonths: getRecurrenceMonths(facility.riskLevel), suggestedNextDate: suggestNextDate(plannedDate, facility.riskLevel) };
  }

  async findAll(currentUser: AuthenticatedUser, query: QuerySchedulesDto, now: Date = new Date()) {
    await this.syncOverdueSchedules(now);
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 20));
    const skip = (page - 1) * limit;
    const where: Prisma.InspectionScheduleWhereInput = {
      facility: { deletedAt: null },
    };
    if (currentUser.role === RoleCode.INSPECTOR) {
      where.inspectorId = currentUser.id;
    } else {
      if (query.inspectorId) where.inspectorId = query.inspectorId;
      const areaFilter = buildAreaFilter(currentUser);
      const leaderFilter = leaderDistrictFilter(currentUser);
      const districtIns = [...(areaFilter.district?.in ?? []), ...(leaderFilter.district?.in ?? [])];
      if (districtIns.length > 0) {
        where.facility = { deletedAt: null, district: { in: districtIns } };
      }
    }
    if (query.facilityId) where.facilityId = query.facilityId;
    if (query.status) where.status = query.status;
    if (query.inspectionType) where.inspectionType = query.inspectionType;
    if (query.fromDate || query.toDate) {
      where.plannedDate = { ...(query.fromDate ? { gte: startOfUtcDay(new Date(query.fromDate)) } : {}), ...(query.toDate ? { lte: endOfUtcDay(new Date(query.toDate)) } : {}) };
    }
    const [items, total] = await Promise.all([
      this.prisma.inspectionSchedule.findMany({ where, skip, take: limit, orderBy: { plannedDate: 'asc' }, include: SCHEDULE_INCLUDE }),
      this.prisma.inspectionSchedule.count({ where }),
    ]);
    return { data: items, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  }

  async findOne(currentUser: AuthenticatedUser, id: string, now: Date = new Date()) {
    await this.syncOverdueSchedules(now);
    const schedule = await this.prisma.inspectionSchedule.findUnique({
      where: { id },
      include: {
        ...SCHEDULE_INCLUDE,
        facility: { select: { ...SCHEDULE_INCLUDE.facility.select, deletedAt: true } },
      },
    });
    if (!schedule) throw new NotFoundException('Không tìm thấy lịch kiểm tra');
    const { deletedAt, ...facility } = schedule.facility;
    if (deletedAt) throw new NotFoundException('Không tìm thấy lịch kiểm tra');
    assertFacilityInScope(currentUser, facility.district);
    if (currentUser.role === RoleCode.INSPECTOR && schedule.inspectorId !== currentUser.id) {
      throw new ForbiddenException('Bạn không có quyền xem lịch kiểm tra của cán bộ khác');
    }
    return { ...schedule, facility };
  }

  async updateStatus(currentUser: AuthenticatedUser, id: string, dto: UpdateScheduleStatusDto, ipAddress?: string, now: Date = new Date()) {
    await this.syncOverdueSchedules(now);
    const existing = await this.prisma.inspectionSchedule.findUnique({
      where: { id },
      include: { facility: { select: { district: true, deletedAt: true } } },
    });
    if (!existing || existing.facility?.deletedAt) throw new NotFoundException('Không tìm thấy lịch kiểm tra');
    assertFacilityInScope(currentUser, existing.facility.district);
    const currentStatus = existing.status as ScheduleStatus;
    if (currentUser.role === RoleCode.INSPECTOR) {
      if (existing.inspectorId !== currentUser.id) throw new ForbiddenException('Bạn không có quyền cập nhật lịch kiểm tra của cán bộ khác');
      if (dto.plannedDate) throw new ForbiddenException('Cán bộ kiểm tra không được phép dời ngày lịch kiểm tra');
      if (currentStatus !== ScheduleStatus.PLANNED || dto.status !== ScheduleStatus.IN_PROGRESS) throw new ForbiddenException('Cán bộ kiểm tra chỉ được phép chuyển lịch của mình từ PLANNED sang IN_PROGRESS');
    }
    const isChangingDate = Boolean(dto.plannedDate) && new Date(dto.plannedDate).getTime() !== existing.plannedDate.getTime();
    let targetStatus = dto.status;
    if (isChangingDate) {
      assertRescheduleAllowed(currentStatus);
      const newDate = new Date(dto.plannedDate);
      const todayStart = startOfVnDay(now);
      if (newDate < todayStart) throw new BadRequestException('Ngày dự kiến mới không được sớm hơn đầu ngày hôm nay');
      if (existing.inspectionType === InspectionType.PERIODIC && !isWorkingDay(newDate)) {
        throw new BadRequestException(
          'Lịch kiểm tra định kỳ không được đặt vào cuối tuần hoặc ngày lễ',
        );
      }
      if (existing.inspectionType === InspectionType.PERIODIC && !isAtLeastWorkingDaysAhead(newDate, now, MIN_NOTICE_WORKING_DAYS)) {
        throw new BadRequestException('Lịch kiểm tra định kỳ phải được báo trước tối thiểu 3 ngày làm việc (NĐ 105/2025 Điều 14)');
      }
      if (currentStatus === ScheduleStatus.OVERDUE) targetStatus = ScheduleStatus.PLANNED;
      const hasDuplicate = await this.lifecycleService.findDuplicate(existing.facilityId, newDate, id);
      if (hasDuplicate) throw new ConflictException('Cơ sở đã có lịch kiểm tra chưa hoàn thành trong cùng ngày dự kiến');
    }
    validateStatusTransition(currentStatus, targetStatus, isChangingDate, dto.rescheduleNote);
    const updated = await this.prisma.inspectionSchedule.update({
      where: { id },
      data: { status: targetStatus, ...(dto.plannedDate ? { plannedDate: new Date(dto.plannedDate) } : {}), ...(dto.rescheduleNote !== undefined ? { rescheduleNote: dto.rescheduleNote.trim() } : {}) },
      include: SCHEDULE_INCLUDE,
    });
    await this.auditService.createLog({ userId: currentUser.id, action: 'UPDATE', entity: 'INSPECTION_SCHEDULE', entityId: updated.id, beforeData: { status: existing.status, plannedDate: existing.plannedDate, rescheduleNote: existing.rescheduleNote }, afterData: { status: updated.status, plannedDate: updated.plannedDate, rescheduleNote: updated.rescheduleNote }, ipAddress });
    return updated;
  }

  async markCompleted(scheduleId: string, actor: AuthenticatedUser, ipAddress?: string) {
    return this.lifecycleService.markCompleted(scheduleId, actor, ipAddress);
  }
}
