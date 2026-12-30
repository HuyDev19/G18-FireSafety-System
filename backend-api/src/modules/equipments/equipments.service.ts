import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { normalizeNfc } from '../../common/utils/area.util';
import {
  assertFacilityAccess,
  buildFacilityScopeWhere,
} from '../../common/utils/facility-scope.util';
import { AuditService } from '../audit/audit.service';
import { RiskService } from '../facilities/risk.service';
import { CreateEquipmentDto } from './dto/create-equipment.dto';
import { QueryEquipmentsDto, QueryFacilityEquipmentsDto } from './dto/query-equipments.dto';
import { UpdateEquipmentDto } from './dto/update-equipment.dto';
import {
  DEFAULT_EXPIRING_THRESHOLD_DAYS,
  enrichEquipmentRecord,
  EquipmentCondition,
  evaluateEquipmentCompliance,
  getEquipmentCategoryLabel,
} from './equipment-rules';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const FACILITY_SUMMARY_SELECT = {
  id: true,
  code: true,
  name: true,
  district: true,
  ward: true,
  riskLevel: true,
} as const;

@Injectable()
export class EquipmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly riskService: RiskService,
    private readonly auditService: AuditService,
  ) {}

  private assertCanMutate(currentUser: AuthenticatedUser): void {
    if (currentUser.role !== RoleCode.ADMIN && currentUser.role !== RoleCode.INSPECTOR) {
      throw new ForbiddenException(
        'Chỉ Quản trị viên hoặc Cán bộ kiểm tra mới có quyền thao tác thiết bị PCCC',
      );
    }
  }

  private async ensureQrCodeUnique(qrCode: string | null, excludeId?: string): Promise<void> {
    if (!qrCode) return;
    const duplicate = await this.prisma.equipment.findUnique({ where: { qrCode } });
    if (duplicate && duplicate.id !== excludeId) {
      throw new ConflictException(`Mã QR thiết bị ${qrCode} đã tồn tại trên hệ thống`);
    }
  }

  private buildEquipmentFilterConditions(
    query: QueryFacilityEquipmentsDto,
    now: Date,
  ): Prisma.EquipmentWhereInput[] {
    const andConditions: Prisma.EquipmentWhereInput[] = [];

    if (query.search) {
      const term = query.search.trim();
      if (term) {
        andConditions.push({
          OR: [
            { name: { contains: term, mode: 'insensitive' } },
            { categoryCode: { contains: term, mode: 'insensitive' } },
            { brandModel: { contains: term, mode: 'insensitive' } },
            { serialNo: { contains: term, mode: 'insensitive' } },
            { locationNote: { contains: term, mode: 'insensitive' } },
            { qrCode: { contains: term, mode: 'insensitive' } },
          ],
        });
      }
    }

    if (query.categoryCode) {
      const normalizedCode = query.categoryCode.trim().toUpperCase();
      if (normalizedCode) {
        andConditions.push({
          categoryCode: { equals: normalizedCode, mode: 'insensitive' },
        });
      }
    }

    if (query.condition) {
      andConditions.push({ condition: query.condition });
    }

    if (query.expiringWithinDays !== undefined) {
      const cutoff = new Date(now.getTime() + query.expiringWithinDays * MS_PER_DAY);
      if (query.includeExpired === false) {
        andConditions.push({
          expiresAt: { gt: now, lte: cutoff },
          condition: { not: EquipmentCondition.EXPIRED },
        });
      } else {
        andConditions.push({
          OR: [{ expiresAt: { lte: cutoff } }, { condition: EquipmentCondition.EXPIRED }],
        });
      }
    }

    if (query.expiredOnly) {
      andConditions.push({
        OR: [{ expiresAt: { lte: now } }, { condition: EquipmentCondition.EXPIRED }],
      });
    }

    if (query.expiryStatus) {
      const thresholdCutoff = new Date(
        now.getTime() + DEFAULT_EXPIRING_THRESHOLD_DAYS * MS_PER_DAY,
      );
      if (query.expiryStatus === 'EXPIRED') {
        andConditions.push({
          OR: [{ expiresAt: { lte: now } }, { condition: EquipmentCondition.EXPIRED }],
        });
      } else if (query.expiryStatus === 'EXPIRING_SOON') {
        andConditions.push({
          expiresAt: { gt: now, lte: thresholdCutoff },
          condition: { not: EquipmentCondition.EXPIRED },
        });
      } else {
        andConditions.push({
          expiresAt: { gt: thresholdCutoff },
          condition: { not: EquipmentCondition.EXPIRED },
        });
      }
    }

    return andConditions;
  }

  /**
   * Danh sách thiết bị PCCC toàn hệ thống (phân trang, lọc sắp hết hạn <= N ngày & phạm vi vai trò).
   */
  async findAll(
    currentUser: AuthenticatedUser,
    query: QueryEquipmentsDto,
    now: Date = new Date(),
  ) {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const skip = (page - 1) * limit;

    const facilityAndConditions: Prisma.FacilityWhereInput[] = [
      { deletedAt: null },
      buildFacilityScopeWhere(currentUser),
    ];
    if (query.district) {
      facilityAndConditions.push({ district: normalizeNfc(query.district) });
    }

    const andConditions: Prisma.EquipmentWhereInput[] = [
      { facility: { AND: facilityAndConditions } },
      ...this.buildEquipmentFilterConditions(query, now),
    ];

    if (query.facilityId) {
      andConditions.push({ facilityId: query.facilityId });
    }

    const where: Prisma.EquipmentWhereInput = { AND: andConditions };

    const [total, items] = await Promise.all([
      this.prisma.equipment.count({ where }),
      this.prisma.equipment.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ expiresAt: 'asc' }, { createdAt: 'desc' }],
        include: {
          facility: { select: FACILITY_SUMMARY_SELECT },
        },
      }),
    ]);

    return {
      data: items.map((item) => enrichEquipmentRecord(item, now)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Danh sách thiết bị PCCC của một cơ sở cụ thể (hỗ trợ ?expiringWithinDays=30 & chống IDOR).
   */
  async findByFacility(
    currentUser: AuthenticatedUser,
    facilityId: string,
    query: QueryFacilityEquipmentsDto,
    now: Date = new Date(),
  ) {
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
      throw new NotFoundException('Không tìm thấy cơ sở hoặc cơ sở đã bị xóa');
    }

    assertFacilityAccess(currentUser, facility);

    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const skip = (page - 1) * limit;

    const where: Prisma.EquipmentWhereInput = {
      AND: [{ facilityId }, ...this.buildEquipmentFilterConditions(query, now)],
    };

    const [total, items] = await Promise.all([
      this.prisma.equipment.count({ where }),
      this.prisma.equipment.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ expiresAt: 'asc' }, { createdAt: 'desc' }],
      }),
    ]);

    return {
      data: items.map((item) => enrichEquipmentRecord(item, now)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Đối chiếu danh mục thiết bị hiện có với định mức thiết bị bắt buộc theo loại hình cơ sở (FR-04).
   */
  async getComplianceByFacility(
    currentUser: AuthenticatedUser,
    facilityId: string,
    now: Date = new Date(),
  ) {
    const facility = await this.prisma.facility.findFirst({
      where: { id: facilityId, deletedAt: null },
      include: {
        facilityType: true,
        equipments: {
          orderBy: [{ expiresAt: 'asc' }, { createdAt: 'desc' }],
        },
      },
    });

    if (!facility) {
      throw new NotFoundException('Không tìm thấy cơ sở hoặc cơ sở đã bị xóa');
    }

    assertFacilityAccess(currentUser, facility);

    const compliance = evaluateEquipmentCompliance(
      facility.facilityType?.requiredEquipments,
      facility.equipments,
      now,
    );

    return {
      facility: {
        id: facility.id,
        code: facility.code,
        name: facility.name,
        district: facility.district,
        riskScore: facility.riskScore,
        riskLevel: facility.riskLevel,
        facilityType: facility.facilityType
          ? {
              id: facility.facilityType.id,
              code: facility.facilityType.code,
              name: facility.facilityType.name,
              inspectionIntervalDays: facility.facilityType.inspectionIntervalDays,
            }
          : null,
      },
      ...compliance,
    };
  }

  /**
   * Chi tiết một thiết bị PCCC kèm kiểm tra quyền truy cập cơ sở (chống IDOR).
   */
  async findById(currentUser: AuthenticatedUser, id: string, now: Date = new Date()) {
    const equipment = await this.prisma.equipment.findFirst({
      where: { id, facility: { deletedAt: null } },
      include: {
        facility: {
          select: {
            ...FACILITY_SUMMARY_SELECT,
            ownerUserId: true,
            assignedInspectorId: true,
          },
        },
      },
    });

    if (!equipment) {
      throw new NotFoundException('Không tìm thấy thiết bị PCCC');
    }

    assertFacilityAccess(currentUser, equipment.facility);

    const { ownerUserId: _o, assignedInspectorId: _i, ...facilitySummary } = equipment.facility;
    return enrichEquipmentRecord(
      {
        ...equipment,
        facility: facilitySummary,
      },
      now,
    );
  }

  /**
   * Thêm mới thiết bị PCCC cho cơ sở, tự động cập nhật điểm rủi ro Nhóm 3 (FR-03) và ghi AuditLog.
   */
  async create(
    currentUser: AuthenticatedUser,
    dto: CreateEquipmentDto,
    ipAddress?: string,
    now: Date = new Date(),
  ) {
    this.assertCanMutate(currentUser);

    const facility = await this.prisma.facility.findFirst({
      where: { id: dto.facilityId, deletedAt: null },
      select: {
        id: true,
        code: true,
        name: true,
        district: true,
        ownerUserId: true,
        assignedInspectorId: true,
      },
    });
    if (!facility) {
      throw new NotFoundException('Không tìm thấy cơ sở hoặc cơ sở đã bị xóa');
    }

    assertFacilityAccess(currentUser, facility);

    const normalizedQr = dto.qrCode?.trim() || null;
    await this.ensureQrCodeUnique(normalizedQr);

    const normalizedCategory = dto.categoryCode.trim().toUpperCase();
    const { created, risk } = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.equipment.create({
        data: {
          facilityId: facility.id,
          categoryCode: normalizedCategory,
          name: dto.name.trim(),
          brandModel: dto.brandModel?.trim() || null,
          serialNo: dto.serialNo?.trim() || null,
          quantity: dto.quantity ?? 1,
          locationNote: dto.locationNote.trim(),
          installedAt: dto.installedAt ? new Date(dto.installedAt) : null,
          lastInspectedAt: dto.lastInspectedAt ? new Date(dto.lastInspectedAt) : null,
          expiresAt: new Date(dto.expiresAt),
          condition: dto.condition ?? EquipmentCondition.GOOD,
          qrCode: normalizedQr,
        },
      });

      const riskResult = await this.riskService.recalculateFacilityRisk(facility.id, {
        performedByUserId: currentUser.id,
        reason: `Thêm thiết bị PCCC: ${saved.name} (${getEquipmentCategoryLabel(saved.categoryCode)})`,
        triggerEvent: 'EQUIPMENT_STATUS_CHANGED',
        tx,
      });

      return { created: saved, risk: riskResult };
    });

    await this.auditService.createLog({
      userId: currentUser.id,
      action: 'CREATE_EQUIPMENT',
      entity: 'EQUIPMENT',
      entityId: created.id,
      afterData: {
        facilityId: created.facilityId,
        categoryCode: created.categoryCode,
        name: created.name,
        quantity: created.quantity,
        condition: created.condition,
        expiresAt: created.expiresAt,
      },
      ipAddress,
    });

    return {
      ...enrichEquipmentRecord(created, now),
      facilityRiskUpdate: {
        riskScore: risk.appliedScore,
        riskLevel: risk.appliedRiskLevel,
        overriddenPreserved: risk.overriddenPreserved,
      },
    };
  }

  /**
   * Cập nhật thông tin/tình trạng/hạn kiểm định thiết bị PCCC và đồng bộ điểm rủi ro FR-03 khi cần.
   */
  async update(
    currentUser: AuthenticatedUser,
    id: string,
    dto: UpdateEquipmentDto,
    ipAddress?: string,
    now: Date = new Date(),
  ) {
    this.assertCanMutate(currentUser);

    const existing = await this.prisma.equipment.findFirst({
      where: { id, facility: { deletedAt: null } },
      include: {
        facility: {
          select: {
            id: true,
            district: true,
            ownerUserId: true,
            assignedInspectorId: true,
          },
        },
      },
    });
    if (!existing) {
      throw new NotFoundException('Không tìm thấy thiết bị PCCC');
    }

    assertFacilityAccess(currentUser, existing.facility);

    let nextQrCode: string | null | undefined;
    if (dto.qrCode !== undefined) {
      nextQrCode = dto.qrCode?.trim() || null;
      if (nextQrCode && nextQrCode !== existing.qrCode) {
        await this.ensureQrCodeUnique(nextQrCode, id);
      }
    }

    const nextCategoryCode = dto.categoryCode ? dto.categoryCode.trim().toUpperCase() : undefined;
    const nextExpiresAt = dto.expiresAt ? new Date(dto.expiresAt) : undefined;

    const shouldRecalculateRisk =
      (nextCategoryCode !== undefined && nextCategoryCode !== existing.categoryCode) ||
      (dto.quantity !== undefined && dto.quantity !== existing.quantity) ||
      (dto.condition !== undefined && dto.condition !== existing.condition) ||
      (nextExpiresAt !== undefined && nextExpiresAt.getTime() !== existing.expiresAt.getTime());

    const { updated, risk } = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.equipment.update({
        where: { id },
        data: {
          categoryCode: nextCategoryCode,
          name: dto.name?.trim(),
          brandModel: dto.brandModel !== undefined ? dto.brandModel?.trim() || null : undefined,
          serialNo: dto.serialNo !== undefined ? dto.serialNo?.trim() || null : undefined,
          quantity: dto.quantity,
          locationNote: dto.locationNote?.trim(),
          installedAt: dto.installedAt ? new Date(dto.installedAt) : undefined,
          lastInspectedAt: dto.lastInspectedAt ? new Date(dto.lastInspectedAt) : undefined,
          expiresAt: nextExpiresAt,
          condition: dto.condition,
          qrCode: nextQrCode,
        },
      });

      if (!shouldRecalculateRisk) {
        return { updated: saved, risk: null };
      }

      const riskResult = await this.riskService.recalculateFacilityRisk(existing.facilityId, {
        performedByUserId: currentUser.id,
        reason: `Cập nhật thiết bị PCCC: ${saved.name} (${getEquipmentCategoryLabel(saved.categoryCode)})`,
        triggerEvent: 'EQUIPMENT_STATUS_CHANGED',
        tx,
      });

      return { updated: saved, risk: riskResult };
    });

    await this.auditService.createLog({
      userId: currentUser.id,
      action: 'UPDATE_EQUIPMENT',
      entity: 'EQUIPMENT',
      entityId: id,
      beforeData: {
        categoryCode: existing.categoryCode,
        name: existing.name,
        quantity: existing.quantity,
        condition: existing.condition,
        expiresAt: existing.expiresAt,
      },
      afterData: {
        categoryCode: updated.categoryCode,
        name: updated.name,
        quantity: updated.quantity,
        condition: updated.condition,
        expiresAt: updated.expiresAt,
      },
      ipAddress,
    });

    return {
      ...enrichEquipmentRecord(updated, now),
      ...(risk
        ? {
            facilityRiskUpdate: {
              riskScore: risk.appliedScore,
              riskLevel: risk.appliedRiskLevel,
              overriddenPreserved: risk.overriddenPreserved,
            },
          }
        : {}),
    };
  }

  /**
   * Xóa thiết bị PCCC, đồng bộ lại điểm rủi ro Nhóm 3 (FR-03) và ghi AuditLog.
   */
  async remove(currentUser: AuthenticatedUser, id: string, ipAddress?: string) {
    this.assertCanMutate(currentUser);

    const existing = await this.prisma.equipment.findFirst({
      where: { id, facility: { deletedAt: null } },
      include: {
        facility: {
          select: {
            id: true,
            district: true,
            ownerUserId: true,
            assignedInspectorId: true,
          },
        },
      },
    });
    if (!existing) {
      throw new NotFoundException('Không tìm thấy thiết bị PCCC');
    }

    assertFacilityAccess(currentUser, existing.facility);

    const risk = await this.prisma.$transaction(async (tx) => {
      await tx.equipment.delete({ where: { id } });
      return this.riskService.recalculateFacilityRisk(existing.facilityId, {
        performedByUserId: currentUser.id,
        reason: `Xóa thiết bị PCCC: ${existing.name} (${getEquipmentCategoryLabel(existing.categoryCode)})`,
        triggerEvent: 'EQUIPMENT_STATUS_CHANGED',
        tx,
      });
    });

    await this.auditService.createLog({
      userId: currentUser.id,
      action: 'DELETE_EQUIPMENT',
      entity: 'EQUIPMENT',
      entityId: id,
      beforeData: {
        facilityId: existing.facilityId,
        categoryCode: existing.categoryCode,
        name: existing.name,
        quantity: existing.quantity,
        condition: existing.condition,
      },
      ipAddress,
    });

    return {
      message: 'Đã xóa thiết bị PCCC thành công',
      id,
      facilityId: existing.facilityId,
      facilityRiskUpdate: {
        riskScore: risk.appliedScore,
        riskLevel: risk.appliedRiskLevel,
        overriddenPreserved: risk.overriddenPreserved,
      },
    };
  }
}
