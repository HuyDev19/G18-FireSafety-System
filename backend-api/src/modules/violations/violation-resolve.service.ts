import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RiskService } from '../facilities/risk.service';
import { VerifyResolveDto } from './dto/verify-resolve.dto';
import { assertViolationAccess } from './violation-scope';

const NOT_FIXING_MESSAGE = 'Chỉ nghiệm thu vi phạm đang ở trạng thái FIXING';
const ALREADY_HANDLED_MESSAGE =
  'Vi phạm đã được xử lý hoặc không ở trạng thái FIXING';

const SEVERITY_LABELS: Record<string, string> = {
  MINOR: 'nhẹ',
  MAJOR: 'nghiêm trọng',
  CRITICAL: 'đặc biệt nghiêm trọng',
};

function buildResolveReason(severity?: string | null): string {
  const label = severity ? SEVERITY_LABELS[severity] : undefined;
  if (!label) {
    return 'Nghiệm thu đạt khắc phục vi phạm PCCC';
  }
  return `Nghiệm thu đạt khắc phục vi phạm PCCC (mức ${label})`;
}

@Injectable()
export class ViolationResolveService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly riskService: RiskService,
  ) {}

  async verifyResolve(
    currentUser: AuthenticatedUser,
    id: string,
    dto: VerifyResolveDto,
    ipAddress?: string,
  ) {
    if (currentUser.role === RoleCode.OWNER) {
      throw new ForbiddenException('Chủ cơ sở không có quyền nghiệm thu vi phạm');
    }
    const reviewNote = dto.reviewNote?.trim();
    if (dto.decision === 'REJECTED' && !reviewNote) {
      throw new BadRequestException(
        'Bắt buộc nhập ghi chú lý do (reviewNote) khi từ chối nghiệm thu',
      );
    }

    const violation = await this.prisma.violation.findUnique({
      where: { id },
      include: {
        facility: {
          select: {
            id: true,
            district: true,
            ownerUserId: true,
            assignedInspectorId: true,
            deletedAt: true,
            riskScore: true,
          },
        },
      },
    });
    if (!violation) {
      throw new NotFoundException('Không tìm thấy vi phạm');
    }
    assertViolationAccess(currentUser, violation.facility);
    if (violation.status !== 'FIXING') {
      throw new BadRequestException(NOT_FIXING_MESSAGE);
    }

    if (dto.decision === 'REJECTED') {
      return this.reject(currentUser, id, reviewNote as string, ipAddress);
    }
    return this.approve(currentUser, id, violation, reviewNote, ipAddress);
  }

  private async approve(
    currentUser: AuthenticatedUser,
    id: string,
    violation: {
      facilityId: string;
      inspectionId: string | null;
      severity?: string | null;
      facility: { riskScore: number };
    },
    reviewNote: string | undefined,
    ipAddress?: string,
  ) {
    const scoreBefore = violation.facility.riskScore;
    const result = await this.prisma.$transaction(async (tx) => {
      const updatedMany = await tx.violation.updateMany({
        where: { id, status: 'FIXING' },
        data: {
          status: 'RESOLVED',
          resolvedAt: new Date(),
          resolutionNote: reviewNote ?? null,
        },
      });
      if (updatedMany.count === 0) {
        throw new BadRequestException(ALREADY_HANDLED_MESSAGE);
      }
      const risk = await this.riskService.recalculateFacilityRisk(
        violation.facilityId,
        {
          tx,
          performedByUserId: currentUser.id,
          reason: buildResolveReason(violation.severity),
          triggerEvent: 'VIOLATION_RESOLVED',
          inspectionId: violation.inspectionId ?? undefined,
        },
      );
      const updated = await tx.violation.findUniqueOrThrow({ where: { id } });
      return { updated, risk };
    });

    const riskInfo = {
      scoreBefore,
      scoreAfter: result.risk.appliedScore,
      riskLevel: result.risk.appliedRiskLevel,
      overriddenPreserved: result.risk.overriddenPreserved,
    };
    await this.auditService.createLog({
      userId: currentUser.id,
      action: 'VERIFY_RESOLVE_VIOLATION',
      entity: 'VIOLATION',
      entityId: id,
      beforeData: { status: 'FIXING' },
      afterData: {
        decision: 'APPROVED',
        verifiedById: currentUser.id,
        reviewNote: reviewNote ?? null,
        status: result.updated.status,
        scoreBefore,
        scoreAfter: riskInfo.scoreAfter,
      },
      ipAddress,
    });
    return { violation: result.updated, risk: riskInfo };
  }

  private async reject(
    currentUser: AuthenticatedUser,
    id: string,
    reviewNote: string,
    ipAddress?: string,
  ) {
    const updatedMany = await this.prisma.violation.updateMany({
      where: { id, status: 'FIXING' },
      data: { status: 'OPEN', resolvedAt: null, resolutionNote: reviewNote },
    });
    if (updatedMany.count === 0) {
      throw new BadRequestException(ALREADY_HANDLED_MESSAGE);
    }
    const updated = await this.prisma.violation.findUniqueOrThrow({ where: { id } });
    await this.auditService.createLog({
      userId: currentUser.id,
      action: 'REJECT_VIOLATION_RESOLUTION',
      entity: 'VIOLATION',
      entityId: id,
      beforeData: { status: 'FIXING' },
      afterData: {
        decision: 'REJECTED',
        verifiedById: currentUser.id,
        reviewNote,
        status: updated.status,
      },
      ipAddress,
    });
    return { violation: updated, risk: null };
  }
}
