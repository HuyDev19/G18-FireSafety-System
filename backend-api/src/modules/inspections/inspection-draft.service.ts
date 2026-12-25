import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { SaveInspectionDraftDto } from './dto/save-inspection-draft.dto';
import { INSPECTION_INCLUDE } from './inspection-include';

function buildDraftData(dto: SaveInspectionDraftDto): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  if (dto.attendees !== undefined) {
    data.attendees = dto.attendees;
  }
  if (dto.representativeName !== undefined) {
    data.representativeName = dto.representativeName;
  }
  if (dto.representativeTitle !== undefined) {
    data.representativeTitle = dto.representativeTitle;
  }
  if (dto.parentAgencyName !== undefined) {
    data.parentAgencyName = dto.parentAgencyName;
  }
  if (dto.inspectingAgencyName !== undefined) {
    data.inspectingAgencyName = dto.inspectingAgencyName;
  }
  if (dto.facilityStatement !== undefined) {
    data.facilityStatement = dto.facilityStatement;
  }
  if (dto.previousRemedyResult !== undefined) {
    data.previousRemedyResult = dto.previousRemedyResult;
  }
  if (dto.conclusion !== undefined) {
    data.conclusion = dto.conclusion;
  }
  if (dto.recommendation !== undefined) {
    data.recommendation = dto.recommendation;
  }
  if (dto.remediationDeadline !== undefined) {
    data.remediationDeadline = new Date(dto.remediationDeadline);
  }
  if (dto.finishedAt !== undefined) {
    data.finishedAt = new Date(dto.finishedAt);
  }
  data.status = 'DRAFT';
  return data;
}

@Injectable()
export class InspectionDraftService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async saveDraft(
    currentUser: AuthenticatedUser,
    scheduleId: string,
    dto: SaveInspectionDraftDto,
    ipAddress?: string,
  ) {
    const schedule = await this.prisma.inspectionSchedule.findUnique({
      where: { id: scheduleId },
      select: {
        id: true, facilityId: true, inspectorId: true, status: true,
        facility: { select: { id: true, facilityTypeId: true, deletedAt: true } },
      },
    });
    if (!schedule || schedule.facility?.deletedAt) {
      throw new NotFoundException('Không tìm thấy lịch kiểm tra');
    }

    if (
      currentUser.role === RoleCode.INSPECTOR &&
      schedule.inspectorId !== currentUser.id
    ) {
      throw new ForbiddenException(
        'Bạn không phải cán bộ kiểm tra được phân công cho lịch này',
      );
    }

    if (
      schedule.status === 'COMPLETED' ||
      schedule.status === 'CANCELLED'
    ) {
      throw new BadRequestException(
        'Không thể chỉnh sửa biên bản của lịch đã hoàn thành hoặc đã hủy',
      );
    }

    const existing = await this.prisma.inspection.findUnique({
      where: { scheduleId },
    });

    if (existing) {
      if (existing.status === 'APPROVED') {
        throw new BadRequestException(
          'Biên bản đã được duyệt, không thể chỉnh sửa',
        );
      }
      if (existing.status === 'SUBMITTED') {
        throw new BadRequestException(
          'Biên bản đang chờ duyệt, không thể chỉnh sửa',
        );
      }
    }

    if (dto.items && dto.items.length > 0) {
      const criteriaIds = dto.items.map((i) => i.criteriaId);
      if (new Set(criteriaIds).size !== criteriaIds.length) {
        throw new BadRequestException(
          'Không được đánh giá trùng lặp cùng một tiêu chí',
        );
      }
      const criteriaList = await this.prisma.inspectionCriteria.findMany({
        where: { id: { in: criteriaIds }, isActive: true },
        select: { id: true },
      });
      const foundIds = new Set(criteriaList.map((c) => c.id));
      const missing = criteriaIds.filter((id) => !foundIds.has(id));
      if (missing.length > 0) {
        throw new BadRequestException(
          `Tiêu chí không tồn tại hoặc đã bị khóa: ${missing.join(', ')}`,
        );
      }
    }

    const refreshed = await this.prisma.$transaction(async (tx) => {
      const now = new Date();

      const inspection = await tx.inspection.upsert({
        where: { scheduleId },
        update: buildDraftData(dto),
        create: {
          scheduleId,
          facilityId: schedule.facilityId,
          inspectorId: schedule.inspectorId,
          startedAt: now,
          status: 'DRAFT',
          attendees: dto.attendees ?? [],
          representativeName: dto.representativeName ?? null,
          representativeTitle: dto.representativeTitle ?? null,
          parentAgencyName: dto.parentAgencyName ?? null,
          inspectingAgencyName: dto.inspectingAgencyName ?? null,
          facilityStatement: dto.facilityStatement ?? null,
          previousRemedyResult: dto.previousRemedyResult ?? null,
          conclusion: dto.conclusion ?? null,
          recommendation: dto.recommendation ?? null,
          remediationDeadline: dto.remediationDeadline
            ? new Date(dto.remediationDeadline)
            : null,
          finishedAt: dto.finishedAt ? new Date(dto.finishedAt) : null,
        },
        include: INSPECTION_INCLUDE,
      });

      if (dto.items && dto.items.length > 0) {
        await tx.inspectionItem.deleteMany({
          where: { inspectionId: inspection.id },
        });
        await tx.inspectionItem.createMany({
          data: dto.items.map((item) => ({
            inspectionId: inspection.id,
            criteriaId: item.criteriaId,
            result: item.result,
            note: item.note ?? null,
            imageUrls: item.imageUrls ?? [],
          })),
        });
      }

      if (
        schedule.status === 'PLANNED' ||
        schedule.status === 'OVERDUE'
      ) {
        await tx.inspectionSchedule.update({
          where: { id: scheduleId },
          data: { status: 'IN_PROGRESS' },
        });
      }

      return tx.inspection.findUniqueOrThrow({
        where: { id: inspection.id },
        include: INSPECTION_INCLUDE,
      });
    });

    await this.auditService.createLog({
      userId: currentUser.id,
      action: 'UPDATE_INSPECTION_DRAFT',
      entity: 'INSPECTION',
      entityId: refreshed.id,
      beforeData: existing
        ? { status: existing.status, score: existing.score }
        : null,
      afterData: {
        status: refreshed.status,
        itemCount: dto.items ? dto.items.length : 0,
      },
      ipAddress,
    });

    return refreshed;
  }
}
