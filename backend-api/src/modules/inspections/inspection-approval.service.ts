import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, RoleCode, Violation } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RiskService } from '../facilities/risk.service';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { ApproveInspectionDto } from './dto/approve-inspection.dto';
import {
  assertFacilityInScope,
  isScopedLeader,
} from './inspection-scope';
import {
  DEFAULT_REMEDIATION_DAYS,
  LEGAL_BASIS,
  buildInspectionHash,
  deriveViolationSeverity,
} from './inspection-rules';
import { INSPECTION_INCLUDE } from './inspection-include';
import { computeNextInspectionDue } from './inspection-next-due';

const RESULT_LABELS: Record<string, string> = {
  PASSED: 'Đạt',
  CONDITIONAL: 'Đạt có điều kiện',
  FAILED: 'Không đạt',
};

function buildApprovalReason(
  result: string | null | undefined,
  items: ReadonlyArray<{ result: string; criteria?: { isMandatory?: boolean } }>,
): string {
  const failItems = items.filter((item) => item.result === 'FAIL');
  const failCount = failItems.length;
  const inferred =
    failCount === 0
      ? 'PASSED'
      : failItems.some((item) => item.criteria?.isMandatory)
        ? 'FAILED'
        : 'CONDITIONAL';
  const label = (result ? RESULT_LABELS[result] : undefined) ?? RESULT_LABELS[inferred];
  return `Duyệt biên bản kiểm tra PC03: kết quả ${label}, ${failCount} tiêu chí không đạt`;
}

@Injectable()
export class InspectionApprovalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly riskService: RiskService,
  ) {}

  async approve(
    currentUser: AuthenticatedUser,
    id: string,
    dto: ApproveInspectionDto,
    ipAddress?: string,
  ) {
    const inspection = await this.prisma.inspection.findUnique({
      where: { id },
      include: {
        ...INSPECTION_INCLUDE,
        facility: {
          select: {
            ...INSPECTION_INCLUDE.facility.select,
            deletedAt: true,
            facilityType: { select: { inspectionIntervalDays: true } },
          },
        },
      },
    });
    if (!inspection || inspection.facility?.deletedAt) {
      throw new NotFoundException('Không tìm thấy biên bản kiểm tra');
    }

    if (
      currentUser.role === RoleCode.LEADER &&
      isScopedLeader(currentUser)
    ) {
      assertFacilityInScope(currentUser, inspection.facility.district);
    }

    if (dto.decision === 'REJECTED') {
      if (!dto.reviewNote?.trim()) {
        throw new BadRequestException(
          'Bắt buộc nhập ghi chú lý do (reviewNote) khi từ chối biên bản',
        );
      }
      const updatedMany = await this.prisma.inspection.updateMany({
        where: { id, status: 'SUBMITTED' },
        data: {
          status: 'REJECTED',
          reviewNote: dto.reviewNote.trim(),
        },
      });
      if (updatedMany.count === 0) {
        throw new BadRequestException(
          'Biên bản đã được xử lý hoặc không ở trạng thái chờ duyệt',
        );
      }
      const updated = await this.prisma.inspection.findUnique({
        where: { id },
        include: INSPECTION_INCLUDE,
      });
      await this.auditService.createLog({
        userId: currentUser.id,
        action: 'REJECT_INSPECTION',
        entity: 'INSPECTION',
        entityId: id,
        beforeData: { status: inspection.status },
        afterData: {
          status: updated?.status,
          reviewNote: dto.reviewNote?.trim(),
        },
        ipAddress,
      });
      return {
        inspection: updated,
        violations: [],
        risk: null,
      };
    }

    // APPROVED
    const scoreBefore = inspection.facility.riskScore;
    const now = new Date();
    const txStartTime = new Date(now.getTime() - 1000);

    const result = await this.prisma.$transaction(async (tx) => {
      // a. Cập nhật Inspection (anti-duplicate qua updateMany)
      const updatedMany = await tx.inspection.updateMany({
        where: { id, status: 'SUBMITTED' },
        data: {
          status: 'APPROVED',
          approvedById: currentUser.id,
          approvedAt: now,
          reviewNote: dto.reviewNote ?? null,
        },
      });
      if (updatedMany.count === 0) {
        throw new BadRequestException(
          'Biên bản đã được xử lý hoặc không ở trạng thái chờ duyệt',
        );
      }

      // b. Cập nhật Lịch COMPLETED, Facility.lastInspectedAt & nextInspectionDue
      const nextInspectionDue = computeNextInspectionDue(
        now,
        inspection.facility.facilityType?.inspectionIntervalDays,
      );
      await tx.inspectionSchedule.update({
        where: { id: inspection.scheduleId },
        data: { status: 'COMPLETED' },
      });
      await tx.facility.update({
        where: { id: inspection.facilityId },
        data: { lastInspectedAt: now, nextInspectionDue },
      });

      // c. SINH VIOLATION cho mỗi item FAIL (idempotent)
      const existingViolations = await tx.violation.findFirst({
        where: { inspectionId: id },
        select: { id: true },
      });
      let createdViolations: Violation[] = [];
      if (!existingViolations) {
        createdViolations = [];
        for (const item of inspection.items) {
          if (item.result === 'FAIL') {
            const v = await tx.violation.create({
              data: {
                facilityId: inspection.facilityId,
                inspectionId: id,
                description:
                  item.criteria.content +
                  (item.note ? ` – ${item.note}` : ''),
                severity: deriveViolationSeverity(item.criteria.isMandatory),
                legalBasis: LEGAL_BASIS,
                deadline: inspection.remediationDeadline
                  ? new Date(inspection.remediationDeadline)
                  : new Date(
                      now.getTime() +
                        DEFAULT_REMEDIATION_DAYS * 24 * 60 * 60 * 1000,
                    ),
                status: 'OPEN',
                evidenceImageUrls: item.imageUrls ?? [],
              },
            });
            createdViolations.push(v);
          }
        }
      }

      // d. Trigger FR-03 (gọi SAU khi tạo violation trong cùng tx)
      const riskResult = await this.riskService.recalculateFacilityRisk(
        inspection.facilityId,
        {
          tx,
          performedByUserId: currentUser.id,
          triggerEvent: 'INSPECTION_APPROVED',
          reason: buildApprovalReason(inspection.result, inspection.items),
        },
      );

      // Gắn inspectionId vào RiskScoreHistory vừa tạo
      await tx.riskScoreHistory.updateMany({
        where: {
          facilityId: inspection.facilityId,
          triggerEvent: 'INSPECTION_APPROVED',
          inspectionId: null,
          recordedAt: { gte: txStartTime },
        },
        data: { inspectionId: id },
      });

      // e. pdfHash
      const hashInputs = {
        id: id,
        approvedAt: now.toISOString(),
        facilityId: inspection.facilityId,
        scheduleId: inspection.scheduleId,
        conclusion: inspection.conclusion ?? null,
        items: inspection.items.map((i) => ({
          criteriaId: i.criteriaId,
          result: i.result,
          note: i.note ?? null,
        })),
      };
      const pdfHash = buildInspectionHash(hashInputs);
      await tx.inspection.update({
        where: { id },
        data: { pdfHash },
      });

      // Đọc lại biên bản sau khi có pdfHash và violations mới
      const refreshed = await tx.inspection.findUnique({
        where: { id },
        include: INSPECTION_INCLUDE,
      });

      return {
        inspection: refreshed,
        violations: createdViolations,
        risk: {
          scoreBefore,
          scoreAfter: riskResult.appliedScore,
          riskLevel: riskResult.appliedRiskLevel,
          overriddenPreserved: riskResult.overriddenPreserved,
        },
      };
    });

    // AuditLog ngoài tx
    await this.auditService.createLog({
      userId: currentUser.id,
      action: 'APPROVE_INSPECTION',
      entity: 'INSPECTION',
      entityId: id,
      beforeData: {
        status: inspection.status,
        score: inspection.score,
        riskScore: scoreBefore,
      },
      afterData: {
        status: result.inspection?.status,
        pdfHash: result.inspection?.pdfHash,
        violationCount: result.violations.length,
        scoreAfter: result.risk.scoreAfter,
        riskLevel: result.risk.riskLevel,
      },
      ipAddress,
    });

    return result;
  }
}
