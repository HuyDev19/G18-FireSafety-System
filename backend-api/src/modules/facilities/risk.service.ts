import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, RiskLevelCode, RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { isAreaAllowed, parseAreaCodes } from '../../common/utils/area.util';
import { AuditService } from '../audit/audit.service';

export interface RiskCalculationInput {
  baseTypeScore: number;              // Điểm loại hình cơ sở (0..30)
  areaM2: number;                     // Quy mô diện tích (m2)
  floors: number;                     // Số tầng
  requiredEquipCount: number;         // Tổng số thiết bị bắt buộc theo FacilityType
  missingOrExpiredEquipCount: number; // Số thiết bị đang thiếu, hỏng hoặc hết hạn
  majorViolationCount12m: number;     // Số vi phạm nghiêm trọng chưa RESOLVED trong 12 tháng (+8đ/lỗi)
  minorViolationCount12m: number;     // Số vi phạm thường chưa RESOLVED trong 12 tháng (+3đ/lỗi)
  fireIncidentCount12m: number;       // Số sự cố cháy nổ trong 12 tháng (+10đ/vụ)
}

export interface RiskBreakdown {
  typeScore: number;
  scaleScore: number;
  equipmentScore: number;
  historyScore: number;
}

export interface RiskCalculationResult {
  score: number;
  riskLevel: RiskLevelCode;
  breakdown: RiskBreakdown;
}

interface RequiredEquipmentRule {
  code: string;
  minQuantity?: number;
}

export function calculateRiskScoreAndLevel(input: RiskCalculationInput): RiskCalculationResult {
  const typeScore = Math.min(30, Math.max(0, Math.round(input.baseTypeScore)));

  let scaleScore = 5;
  if (input.areaM2 > 5000 || input.floors >= 7) scaleScore = 20;
  else if (input.areaM2 >= 1000) scaleScore = 15;
  else if (input.areaM2 >= 300) scaleScore = 10;

  let equipRatio = 0;
  if (input.requiredEquipCount > 0) {
    equipRatio = Math.min(
      1,
      Math.max(0, input.missingOrExpiredEquipCount / input.requiredEquipCount),
    );
  }
  const equipmentScore = Math.min(25, Math.round(equipRatio * 25));

  const majorCount = Math.max(0, input.majorViolationCount12m);
  const minorCount = Math.max(0, input.minorViolationCount12m);
  const incidentCount = Math.max(0, input.fireIncidentCount12m);
  const historyRaw = majorCount * 8 + minorCount * 3 + incidentCount * 10;
  const historyScore = Math.min(25, Math.max(0, historyRaw));

  const score = Math.min(100, Math.max(0, typeScore + scaleScore + equipmentScore + historyScore));

  let riskLevel: RiskLevelCode = RiskLevelCode.LOW;
  if (score >= 65) riskLevel = RiskLevelCode.HIGH;
  else if (score >= 35) riskLevel = RiskLevelCode.MEDIUM;

  return {
    score,
    riskLevel,
    breakdown: {
      typeScore,
      scaleScore,
      equipmentScore,
      historyScore,
    },
  };
}

export interface TriggerApprovedResult {
  scoreBefore: number;
  scoreAfter: number;
  riskLevel: RiskLevelCode;
  riskScoreHistoryId: string;
}

export interface TriggerResolvedResult {
  scoreBefore: number;
  scoreAfter: number;
  riskLevel: RiskLevelCode;
  riskScoreHistoryId: string;
}

@Injectable()
export class RiskService {
  private readonly logger = new Logger(RiskService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  /**
   * Xác định mức rủi ro theo tổng điểm (0–100)
   * 0 - 34: LOW (Xanh)
   * 35 - 64: MEDIUM (Vàng)
   * 65 - 100: HIGH (Đỏ)
   */
  calculateRiskLevel(score: number): RiskLevelCode {
    if (score >= 65) return RiskLevelCode.HIGH;
    if (score >= 35) return RiskLevelCode.MEDIUM;
    return RiskLevelCode.LOW;
  }

  /**
   * TRIGGER 1: Đồng bộ điểm rủi ro 4 nhóm FR-03 khi Lãnh đạo duyệt Biên bản PC03 (Inspection.status = APPROVED)
   * - Cập nhật lastInspectedAt và ủy quyền tính lại toàn diện 4 nhóm qua recalculateFacilityRisk()
   */
  async onInspectionApproved(
    facilityId: string,
    inspectionId: string,
    performedByUserId?: string,
    customReason?: string,
  ): Promise<TriggerApprovedResult> {
    const facility = await this.prisma.facility.findFirst({
      where: { id: facilityId, deletedAt: null },
      select: { id: true, riskScore: true, riskLevel: true },
    });

    if (!facility) {
      throw new NotFoundException(`Không tìm thấy cơ sở có ID: ${facilityId}`);
    }

    const inspection = await this.prisma.inspection.findUnique({
      where: { id: inspectionId },
      select: { id: true },
    });

    if (!inspection) {
      throw new NotFoundException(`Không tìm thấy biên bản kiểm tra có ID: ${inspectionId}`);
    }

    const scoreBefore = facility.riskScore;
    const changeReason =
      customReason ||
      'Lãnh đạo duyệt Biên bản PC03: tính lại điểm rủi ro 4 nhóm FR-03';

    const { recalculated, riskScoreHistoryId } = await this.prisma.$transaction(async (tx) => {
      await tx.facility.update({
        where: { id: facilityId },
        data: { lastInspectedAt: new Date() },
      });

      const recalc = await this.recalculateFacilityRisk(facilityId, {
        performedByUserId,
        reason: changeReason,
        triggerEvent: 'INSPECTION_APPROVED',
        inspectionId,
        tx,
      });

      let historyId = recalc.riskScoreHistoryId;
      if (!historyId) {
        const createdHistory = await tx.riskScoreHistory.create({
          data: {
            facilityId,
            inspectionId,
            scoreBefore,
            scoreAfter: recalc.appliedScore,
            triggerEvent: 'INSPECTION_APPROVED',
            changeReason,
          },
        });
        historyId = createdHistory.id;
      }

      return { recalculated: recalc, riskScoreHistoryId: historyId };
    });

    await this.auditService.createLog({
      userId: performedByUserId,
      action: 'INSPECTION_APPROVED_RISK_UPDATE',
      entity: 'FACILITY',
      entityId: facilityId,
      beforeData: { riskScore: scoreBefore, riskLevel: facility.riskLevel },
      afterData: {
        riskScore: recalculated.appliedScore,
        riskLevel: recalculated.appliedRiskLevel,
        breakdown: recalculated.breakdown,
        overriddenPreserved: recalculated.overriddenPreserved,
      },
    });

    this.logger.log(
      `[TRIGGER 1 - APPROVED] Cơ sở ${facilityId}: ${scoreBefore}đ -> ${recalculated.appliedScore}đ (${recalculated.appliedRiskLevel})`,
    );

    return {
      scoreBefore,
      scoreAfter: recalculated.appliedScore,
      riskLevel: recalculated.appliedRiskLevel,
      riskScoreHistoryId,
    };
  }

  /**
   * TRIGGER 2: Đồng bộ điểm rủi ro 4 nhóm FR-03 khi Cán bộ nghiệm thu khắc phục vi phạm (Violation.status = RESOLVED)
   * - Đánh dấu vi phạm RESOLVED trước, sau đó gọi recalculateFacilityRisk() tính lại toàn bộ 4 nhóm từ đầu
   */
  async onViolationResolved(
    facilityId: string,
    violationId: string,
    performedByUserId?: string,
    options?: { deduction?: number; resolutionNote?: string },
  ): Promise<TriggerResolvedResult> {
    const facility = await this.prisma.facility.findFirst({
      where: { id: facilityId, deletedAt: null },
      select: { id: true, riskScore: true, riskLevel: true },
    });

    if (!facility) {
      throw new NotFoundException(`Không tìm thấy cơ sở có ID: ${facilityId}`);
    }

    const violation = await this.prisma.violation.findUnique({
      where: { id: violationId },
      select: { id: true, facilityId: true, inspectionId: true, status: true },
    });

    if (!violation) {
      throw new NotFoundException(`Không tìm thấy vi phạm có ID: ${violationId}`);
    }

    if (violation.facilityId !== facilityId) {
      throw new BadRequestException('Vi phạm không thuộc về cơ sở này');
    }

    const scoreBefore = facility.riskScore;
    const resolutionNote =
      options?.resolutionNote ||
      'Cán bộ xác nhận hoàn thành khắc phục vi phạm, tính lại điểm rủi ro 4 nhóm FR-03';

    const { recalculated, riskScoreHistoryId } = await this.prisma.$transaction(async (tx) => {
      await tx.violation.update({
        where: { id: violationId },
        data: {
          status: 'RESOLVED',
          resolvedAt: new Date(),
          resolutionNote,
        },
      });

      const recalc = await this.recalculateFacilityRisk(facilityId, {
        performedByUserId,
        reason: resolutionNote,
        triggerEvent: 'VIOLATION_RESOLVED',
        inspectionId: violation.inspectionId ?? undefined,
        tx,
      });

      let historyId = recalc.riskScoreHistoryId;
      if (!historyId) {
        const createdHistory = await tx.riskScoreHistory.create({
          data: {
            facilityId,
            inspectionId: violation.inspectionId,
            scoreBefore,
            scoreAfter: recalc.appliedScore,
            triggerEvent: 'VIOLATION_RESOLVED',
            changeReason: resolutionNote,
          },
        });
        historyId = createdHistory.id;
      }

      return { recalculated: recalc, riskScoreHistoryId: historyId };
    });

    await this.auditService.createLog({
      userId: performedByUserId,
      action: 'VIOLATION_RESOLVED_RISK_UPDATE',
      entity: 'VIOLATION',
      entityId: violationId,
      beforeData: {
        violationStatus: violation.status,
        facilityRiskScore: scoreBefore,
        facilityRiskLevel: facility.riskLevel,
      },
      afterData: {
        violationStatus: 'RESOLVED',
        facilityRiskScore: recalculated.appliedScore,
        facilityRiskLevel: recalculated.appliedRiskLevel,
        breakdown: recalculated.breakdown,
        overriddenPreserved: recalculated.overriddenPreserved,
      },
    });

    this.logger.log(
      `[TRIGGER 2 - RESOLVED] Cơ sở ${facilityId}: ${scoreBefore}đ -> ${recalculated.appliedScore}đ (${recalculated.appliedRiskLevel})`,
    );

    return {
      scoreBefore,
      scoreAfter: recalculated.appliedScore,
      riskLevel: recalculated.appliedRiskLevel,
      riskScoreHistoryId,
    };
  }

  /**
   * Tính lại toàn diện điểm nguy hiểm 0–100 (4 nhóm FR-03) từ dữ liệu thực tế của cơ sở.
   * - Tạo bản ghi RiskAssessment kèm breakdown 4 nhóm.
   * - Nếu facility.riskOverridden = true: giữ nguyên điểm/mức thủ công đang áp dụng, không âm thầm ghi đè.
   * - Nếu facility.riskOverridden = false: cập nhật Facility.riskScore, Facility.riskLevel và ghi RiskScoreHistory nếu điểm thay đổi.
   */
  async recalculateFacilityRisk(
    facilityId: string,
    options?: {
      performedByUserId?: string;
      reason?: string;
      triggerEvent?: string;
      inspectionId?: string;
      tx?: Prisma.TransactionClient;
    },
  ): Promise<
    RiskCalculationResult & {
      appliedScore: number;
      appliedRiskLevel: RiskLevelCode;
      overriddenPreserved: boolean;
      riskScoreHistoryId?: string;
    }
  > {
    const db = options?.tx ?? this.prisma;
    const now = new Date();
    const twelveMonthsAgo = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);

    const facility = await db.facility.findFirst({
      where: { id: facilityId, deletedAt: null },
      include: {
        facilityType: true,
        equipments: true,
        violations: {
          where: {
            status: { not: 'RESOLVED' },
            createdAt: { gte: twelveMonthsAgo },
          },
        },
        incidents: {
          where: {
            occurredAt: { gte: twelveMonthsAgo },
            incidentType: 'FIRE',
          },
        },
      },
    });

    if (!facility) {
      throw new NotFoundException(`Không tìm thấy cơ sở có ID: ${facilityId}`);
    }

    const requiredRules = Array.isArray(facility.facilityType?.requiredEquipments)
      ? (facility.facilityType.requiredEquipments as unknown as RequiredEquipmentRule[])
      : [];

    let requiredEquipCount = 0;
    let missingOrExpiredEquipCount = 0;

    if (requiredRules.length > 0) {
      const validQtyByCategory = new Map<string, number>();
      for (const eq of facility.equipments) {
        const isGoodAndValid = eq.condition === 'GOOD' && eq.expiresAt > now;
        if (isGoodAndValid) {
          validQtyByCategory.set(
            eq.categoryCode,
            (validQtyByCategory.get(eq.categoryCode) ?? 0) + eq.quantity,
          );
        }
      }

      for (const rule of requiredRules) {
        if (!rule?.code) continue;
        const minQty = Math.max(1, rule.minQuantity ?? 1);
        requiredEquipCount += minQty;
        const available = validQtyByCategory.get(rule.code) ?? 0;
        missingOrExpiredEquipCount += Math.max(0, minQty - available);
      }
    } else if (facility.equipments.length > 0) {
      for (const eq of facility.equipments) {
        requiredEquipCount += eq.quantity;
        if (eq.condition !== 'GOOD' || eq.expiresAt <= now) {
          missingOrExpiredEquipCount += eq.quantity;
        }
      }
    }

    let majorViolationCount12m = 0;
    let minorViolationCount12m = 0;
    for (const violation of facility.violations) {
      if (violation.severity === 'CRITICAL' || violation.severity === 'MAJOR') {
        majorViolationCount12m += 1;
      } else {
        minorViolationCount12m += 1;
      }
    }

    const calculated = calculateRiskScoreAndLevel({
      baseTypeScore: facility.facilityType?.baseRiskScore ?? 15,
      areaM2: facility.areaM2,
      floors: facility.floors,
      requiredEquipCount,
      missingOrExpiredEquipCount,
      majorViolationCount12m,
      minorViolationCount12m,
      fireIncidentCount12m: facility.incidents.length,
    });

    const reason = options?.reason || 'Tự động tính lại điểm nguy hiểm FR-03 theo 4 nhóm tiêu chí';

    await db.riskAssessment.create({
      data: {
        facilityId: facility.id,
        score: calculated.score,
        riskLevel: calculated.riskLevel,
        breakdown: calculated.breakdown as unknown as Prisma.InputJsonValue,
        isManual: false,
        reason,
        assessedBy: options?.performedByUserId ?? 'SYSTEM',
      },
    });

    if (facility.riskOverridden) {
      return {
        ...calculated,
        appliedScore: facility.riskScore,
        appliedRiskLevel: facility.riskLevel,
        overriddenPreserved: true,
      };
    }

    const isCreationEvent = options?.triggerEvent === 'FACILITY_CREATED';
    const scoreChanged =
      facility.riskScore !== calculated.score || facility.riskLevel !== calculated.riskLevel;

    let riskScoreHistoryId: string | undefined;
    if (scoreChanged) {
      await db.facility.update({
        where: { id: facility.id },
        data: {
          riskScore: calculated.score,
          riskLevel: calculated.riskLevel,
        },
      });
    }

    if (scoreChanged || isCreationEvent) {
      const history = await db.riskScoreHistory.create({
        data: {
          facilityId: facility.id,
          ...(options?.inspectionId ? { inspectionId: options.inspectionId } : {}),
          scoreBefore: isCreationEvent ? calculated.score : facility.riskScore,
          scoreAfter: calculated.score,
          triggerEvent: options?.triggerEvent || 'FACILITY_RECALCULATED',
          changeReason: reason,
        },
      });
      riskScoreHistoryId = history?.id;
    }

    return {
      ...calculated,
      appliedScore: calculated.score,
      appliedRiskLevel: calculated.riskLevel,
      overriddenPreserved: false,
      riskScoreHistoryId,
    };
  }

  /**
   * Lấy lịch sử biến động điểm rủi ro phục vụ vẽ biểu đồ Trend Chart (kèm kiểm soát IDOR)
   */
  async getRiskScoreHistories(facilityId: string, currentUser?: AuthenticatedUser) {
    if (currentUser) {
      const facility = await this.prisma.facility.findFirst({
        where: { id: facilityId, deletedAt: null },
        select: {
          id: true,
          district: true,
          ownerUserId: true,
          assignedInspectorId: true,
        },
      });

      if (!facility) {
        throw new NotFoundException(`Không tìm thấy cơ sở có ID: ${facilityId}`);
      }

      if (currentUser.role === RoleCode.OWNER && facility.ownerUserId !== currentUser.id) {
        throw new ForbiddenException('Bạn không có quyền xem lịch sử rủi ro của cơ sở khác');
      }

      if (currentUser.role === RoleCode.INSPECTOR) {
        const isAssigned = facility.assignedInspectorId === currentUser.id;
        const isAllowedArea = isAreaAllowed(
          currentUser.areaCode,
          facility.district,
          currentUser.role,
        );
        if (!isAssigned && !isAllowedArea) {
          throw new ForbiddenException(
            'Bạn không có quyền xem lịch sử rủi ro cơ sở ngoài địa bàn phụ trách',
          );
        }
      } else if (
        currentUser.role === RoleCode.LEADER &&
        currentUser.areaCode &&
        !parseAreaCodes(currentUser.areaCode).includes('ALL')
      ) {
        if (!isAreaAllowed(currentUser.areaCode, facility.district)) {
          throw new ForbiddenException(
            'Lãnh đạo không có quyền xem lịch sử rủi ro cơ sở ngoài địa bàn phụ trách',
          );
        }
      }
    }

    return this.prisma.riskScoreHistory.findMany({
      where: { facilityId },
      orderBy: { recordedAt: 'asc' },
      include: {
        inspection: {
          select: {
            id: true,
            score: true,
            result: true,
            submittedAt: true,
            approvedAt: true,
          },
        },
      },
    });
  }
}
