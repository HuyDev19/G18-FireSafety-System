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
import { startOfNextVnDay } from '../schedules/schedule-rules';
import {
  calculateInspectionScore,
  InspectionItemInput,
} from './inspection-rules';
import { INSPECTION_INCLUDE } from './inspection-include';

@Injectable()
export class InspectionSubmitService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async submit(
    currentUser: AuthenticatedUser,
    scheduleId: string,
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
        'Không thể nộp biên bản của lịch đã hoàn thành hoặc đã hủy',
      );
    }

    const inspection = await this.prisma.inspection.findUnique({
      where: { scheduleId },
      include: {
        items: { include: { criteria: true } },
        violations: true,
      },
    });
    if (!inspection) {
      throw new NotFoundException('Lịch kiểm tra này chưa có biên bản');
    }
    if (inspection.status !== 'DRAFT' && inspection.status !== 'REJECTED') {
      throw new BadRequestException(
        'Chỉ có thể nộp biên bản ở trạng thái DRAFT hoặc REJECTED',
      );
    }

    if (
      !inspection.attendees ||
      inspection.attendees.length === 0
    ) {
      throw new BadRequestException(
        'Bắt buộc có ít nhất 1 người tham gia kiểm tra (attendees)',
      );
    }

    const mandatoryCriteria = await this.prisma.inspectionCriteria.findMany({
      where: {
        isActive: true,
        isMandatory: true,
        OR: [
          { facilityTypeId: null },
          { facilityTypeId: schedule.facility.facilityTypeId },
        ],
      },
      select: { id: true },
    });
    const answeredIds = new Set(
      inspection.items.map((i) => i.criteriaId),
    );
    const missing = mandatoryCriteria.filter(
      (c) => !answeredIds.has(c.id),
    );
    if (missing.length > 0) {
      throw new BadRequestException(
        `Thiếu đánh giá cho ${missing.length} tiêu chí bắt buộc: ${missing
          .map((c) => c.id)
          .join(', ')}`,
      );
    }

    const hasFail = inspection.items.some((i) => i.result === 'FAIL');
    if (hasFail) {
      if (!inspection.remediationDeadline) {
        throw new BadRequestException(
          'Có tiêu chí không đáp ứng, bắt buộc nhập hạn khắc phục',
        );
      }
      const deadline = new Date(inspection.remediationDeadline);
      const minDeadline = startOfNextVnDay(new Date());
      if (deadline < minDeadline) {
        throw new BadRequestException(
          'Hạn khắc phục phải từ ngày kế tiếp trở lên (theo giờ Việt Nam)',
        );
      }
    }

    const criteriaMap = new Map<
      string,
      { id: string; weight: number; isMandatory: boolean }
    >();
    const allCriteria = await this.prisma.inspectionCriteria.findMany({
      where: { id: { in: inspection.items.map((i) => i.criteriaId) } },
      select: { id: true, weight: true, isMandatory: true },
    });
    for (const c of allCriteria) {
      criteriaMap.set(c.id, {
        id: c.id, weight: c.weight, isMandatory: c.isMandatory,
      });
    }

    const itemsInput: InspectionItemInput[] = inspection.items.map((i) => ({
      criteriaId: i.criteriaId,
      result: i.result as 'PASS' | 'FAIL' | 'NA',
      note: i.note ?? undefined,
    }));
    const calc = calculateInspectionScore(
      itemsInput,
      criteriaMap as Map<string, { id: string; weight: number; isMandatory: boolean }>,
    );

    const now = new Date();
    const updated = await this.prisma.inspection.update({
      where: { id: inspection.id },
      data: {
        score: calc.score,
        result: calc.result,
        status: 'SUBMITTED',
        submittedAt: now,
        finishedAt: inspection.finishedAt ?? now,
      },
      include: INSPECTION_INCLUDE,
    });

    await this.auditService.createLog({
      userId: currentUser.id,
      action: 'SUBMIT_INSPECTION',
      entity: 'INSPECTION',
      entityId: updated.id,
      beforeData: { status: inspection.status, score: inspection.score },
      afterData: {
        status: updated.status,
        score: updated.score,
        result: updated.result,
        submittedAt: updated.submittedAt,
      },
      ipAddress,
    });

    return updated;
  }
}
