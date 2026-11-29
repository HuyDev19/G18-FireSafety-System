import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, RiskLevelCode, RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { isAreaAllowed, normalizeNfc, parseAreaCodes } from '../../common/utils/area.util';
import { AuditService } from '../audit/audit.service';
import { CreateFacilityDto } from './dto/create-facility.dto';
import { OverrideRiskDto } from './dto/override-risk.dto';
import { QueryFacilitiesDto } from './dto/query-facilities.dto';
import { UpdateFacilityDto } from './dto/update-facility.dto';
import { RiskService } from './risk.service';

@Injectable()
export class FacilitiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly riskService: RiskService,
    private readonly auditService: AuditService,
  ) {}

  /**
   * Xây dựng bộ lọc phạm vi cơ sở theo vai trò & địa bàn (chống IDOR)
   */
  private buildFacilityScopeWhere(currentUser: AuthenticatedUser): Prisma.FacilityWhereInput {
    if (currentUser.role === RoleCode.ADMIN) {
      return {};
    }

    if (currentUser.role === RoleCode.OWNER) {
      return { ownerUserId: currentUser.id };
    }

    const areas = parseAreaCodes(currentUser.areaCode);
    if (currentUser.role === RoleCode.LEADER) {
      if (areas.length === 0 || areas.includes('ALL')) {
        return {};
      }
      return { district: { in: areas } };
    }

    // INSPECTOR
    if (areas.includes('ALL')) {
      return {};
    }
    if (areas.length > 0) {
      return {
        OR: [{ assignedInspectorId: currentUser.id }, { district: { in: areas } }],
      };
    }
    return { assignedInspectorId: currentUser.id };
  }

  /**
   * Kiểm tra quyền truy cập/chỉnh sửa một bản ghi cơ sở cụ thể
   */
  private assertFacilityAccess(
    currentUser: AuthenticatedUser,
    facility: {
      district: string;
      ownerUserId: string | null;
      assignedInspectorId: string | null;
    },
  ) {
    if (currentUser.role === RoleCode.ADMIN) {
      return;
    }

    if (currentUser.role === RoleCode.OWNER) {
      if (facility.ownerUserId !== currentUser.id) {
        throw new ForbiddenException('Chủ cơ sở chỉ được xem thông tin cơ sở thuộc sở hữu của mình');
      }
      return;
    }

    if (currentUser.role === RoleCode.INSPECTOR) {
      const isAssigned = facility.assignedInspectorId === currentUser.id;
      const isAllowedArea = isAreaAllowed(
        currentUser.areaCode,
        facility.district,
        currentUser.role,
      );
      if (!isAssigned && !isAllowedArea) {
        throw new ForbiddenException('Bạn không có quyền truy cập cơ sở ngoài địa bàn phụ trách');
      }
      return;
    }

    if (
      currentUser.role === RoleCode.LEADER &&
      currentUser.areaCode &&
      !parseAreaCodes(currentUser.areaCode).includes('ALL')
    ) {
      if (!isAreaAllowed(currentUser.areaCode, facility.district, currentUser.role)) {
        throw new ForbiddenException('Lãnh đạo không có quyền truy cập cơ sở ngoài địa bàn phụ trách');
      }
    }
  }

  /**
   * Tự sinh mã cơ sở duy nhất theo chuẩn CS-HCM-XXXX
   */
  private async generateUniqueFacilityCode(): Promise<string> {
    const total = await this.prisma.facility.count();
    for (let offset = 1; offset <= 20; offset++) {
      const candidate = `CS-HCM-${String(total + offset).padStart(4, '0')}`;
      const exists = await this.prisma.facility.findUnique({ where: { code: candidate } });
      if (!exists) return candidate;
    }
    return `CS-HCM-${Date.now().toString().slice(-6)}`;
  }

  /**
   * Danh sách loại hình cơ sở (FacilityType) phục vụ dropdown & tính điểm
   */
  async findTypes() {
    return this.prisma.facilityType.findMany({
      orderBy: { name: 'asc' },
    });
  }

  /**
   * Danh sách cơ sở phân trang & lọc đa tiêu chí (FR-02)
   */
  async findAll(currentUser: AuthenticatedUser, query: QueryFacilitiesDto) {
    const page = Math.max(1, query.page || 1);
    const limit = Math.max(1, query.limit || 20);
    const skip = (page - 1) * limit;

    const andConditions: Prisma.FacilityWhereInput[] = [
      { deletedAt: null },
      this.buildFacilityScopeWhere(currentUser),
    ];

    if (query.search) {
      const term = query.search.trim();
      andConditions.push({
        OR: [
          { code: { contains: term, mode: 'insensitive' } },
          { name: { contains: term, mode: 'insensitive' } },
          { address: { contains: term, mode: 'insensitive' } },
          { ownerName: { contains: term, mode: 'insensitive' } },
        ],
      });
    }

    if (query.district) {
      andConditions.push({ district: normalizeNfc(query.district) });
    }
    if (query.ward) {
      andConditions.push({ ward: normalizeNfc(query.ward) });
    }
    if (query.facilityTypeId) {
      andConditions.push({ facilityTypeId: query.facilityTypeId });
    }
    if (query.riskLevel) {
      andConditions.push({ riskLevel: query.riskLevel });
    }
    if (query.status) {
      andConditions.push({ status: query.status });
    }
    if (query.hasOpenViolation) {
      andConditions.push({
        violations: {
          some: { status: { in: ['OPEN', 'FIXING', 'OVERDUE'] } },
        },
      });
    }
    if (query.overdueInspection) {
      andConditions.push({
        nextInspectionDue: { lt: new Date() },
      });
    }

    const where: Prisma.FacilityWhereInput = { AND: andConditions };

    const [total, items] = await Promise.all([
      this.prisma.facility.count({ where }),
      this.prisma.facility.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ riskScore: 'desc' }, { createdAt: 'desc' }],
        include: {
          facilityType: {
            select: { id: true, code: true, name: true, baseRiskScore: true },
          },
          assignedInspector: {
            select: { id: true, fullName: true, email: true },
          },
          _count: {
            select: {
              equipments: true,
              violations: { where: { status: { not: 'RESOLVED' } } },
              incidents: true,
              documents: true,
            },
          },
        },
      }),
    ]);

    const mapped = items.map(({ _count, facilityType, ...rest }) => ({
      ...rest,
      facilityTypeName: facilityType?.name,
      facilityType,
      hasOpenViolation: _count.violations > 0,
      openViolationCount: _count.violations,
      equipmentCount: _count.equipments,
      incidentCount: _count.incidents,
      documentCount: _count.documents,
    }));

    return {
      data: mapped,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Dữ liệu marker tối giản cho Bản đồ số PCCC (FR-09)
   */
  async getMapMarkers(currentUser: AuthenticatedUser, query: QueryFacilitiesDto) {
    const andConditions: Prisma.FacilityWhereInput[] = [
      { deletedAt: null },
      this.buildFacilityScopeWhere(currentUser),
    ];

    if (query.district) {
      andConditions.push({ district: normalizeNfc(query.district) });
    }
    if (query.facilityTypeId) {
      andConditions.push({ facilityTypeId: query.facilityTypeId });
    }
    if (query.riskLevel) {
      andConditions.push({ riskLevel: query.riskLevel });
    }
    if (query.status) {
      andConditions.push({ status: query.status });
    }
    if (query.hasOpenViolation) {
      andConditions.push({
        violations: {
          some: { status: { in: ['OPEN', 'FIXING', 'OVERDUE'] } },
        },
      });
    }
    if (query.overdueInspection) {
      andConditions.push({
        nextInspectionDue: { lt: new Date() },
      });
    }

    const facilities = await this.prisma.facility.findMany({
      where: { AND: andConditions },
      select: {
        id: true,
        code: true,
        name: true,
        district: true,
        ward: true,
        facilityTypeId: true,
        latitude: true,
        longitude: true,
        riskScore: true,
        riskLevel: true,
        status: true,
        nextInspectionDue: true,
        _count: {
          select: {
            violations: { where: { status: { not: 'RESOLVED' } } },
          },
        },
      },
      orderBy: { riskScore: 'desc' },
    });

    return facilities.map(({ _count, ...item }) => ({
      ...item,
      hasOpenViolation: _count.violations > 0,
    }));
  }

  /**
   * Chi tiết một cơ sở kèm kiểm soát quyền (chống IDOR)
   */
  async findById(currentUser: AuthenticatedUser, id: string) {
    const facility = await this.prisma.facility.findFirst({
      where: { id, deletedAt: null },
      include: {
        facilityType: true,
        assignedInspector: {
          select: { id: true, fullName: true, email: true, phone: true, areaCode: true },
        },
        ownerUser: {
          select: { id: true, fullName: true, email: true, phone: true, isActive: true },
        },
        riskAssessments: {
          orderBy: { assessedAt: 'desc' },
          take: 5,
        },
        _count: {
          select: {
            equipments: true,
            violations: { where: { status: { not: 'RESOLVED' } } },
            incidents: true,
            documents: true,
            schedules: true,
          },
        },
      },
    });

    if (!facility) {
      throw new NotFoundException('Không tìm thấy cơ sở hoặc cơ sở đã bị xóa');
    }

    this.assertFacilityAccess(currentUser, facility);

    const { _count, ...rest } = facility;
    return {
      ...rest,
      facilityTypeName: facility.facilityType?.name,
      hasOpenViolation: _count.violations > 0,
      counts: _count,
    };
  }

  /**
   * Tạo mới cơ sở PCCC và tự động chấm điểm rủi ro ban đầu (FR-02, FR-03)
   */
  async create(currentUser: AuthenticatedUser, dto: CreateFacilityDto, ipAddress?: string) {
    const normalizedDistrict = normalizeNfc(dto.district);
    const normalizedWard = normalizeNfc(dto.ward);

    if (
      currentUser.role === RoleCode.INSPECTOR &&
      !isAreaAllowed(currentUser.areaCode, normalizedDistrict, currentUser.role)
    ) {
      throw new ForbiddenException('Bạn không có quyền tạo cơ sở ngoài địa bàn được phân công');
    }

    const facilityType = await this.prisma.facilityType.findUnique({
      where: { id: dto.facilityTypeId },
    });
    if (!facilityType) {
      throw new NotFoundException('Loại hình cơ sở không tồn tại');
    }

    if (dto.assignedInspectorId) {
      const inspector = await this.prisma.user.findFirst({
        where: { id: dto.assignedInspectorId, deletedAt: null, isActive: true },
      });
      if (!inspector || inspector.role === RoleCode.OWNER) {
        throw new BadRequestException('Cán bộ được phân công không hợp lệ');
      }
    }

    let code = dto.code?.trim().toUpperCase();
    if (code) {
      const duplicate = await this.prisma.facility.findUnique({ where: { code } });
      if (duplicate) {
        throw new ConflictException(`Mã cơ sở ${code} đã tồn tại trên hệ thống`);
      }
    } else {
      code = await this.generateUniqueFacilityCode();
    }

    const resolvedInspectorId =
      dto.assignedInspectorId ??
      (currentUser.role === RoleCode.INSPECTOR ? currentUser.id : undefined);

    const created = await this.prisma.$transaction(async (tx) => {
      const facility = await tx.facility.create({
        data: {
          code,
          name: dto.name.trim(),
          facilityTypeId: dto.facilityTypeId,
          address: dto.address.trim(),
          ward: normalizedWard,
          district: normalizedDistrict,
          province: normalizeNfc(dto.province || 'TP. Hồ Chí Minh'),
          areaM2: dto.areaM2,
          floors: dto.floors,
          builtYear: dto.builtYear,
          ownerName: dto.ownerName.trim(),
          ownerPhone: dto.ownerPhone.trim(),
          ownerEmail: dto.ownerEmail?.toLowerCase().trim(),
          assignedInspectorId: resolvedInspectorId,
          latitude: dto.latitude,
          longitude: dto.longitude,
          status: dto.status,
        },
      });

      const risk = await this.riskService.recalculateFacilityRisk(facility.id, {
        performedByUserId: currentUser.id,
        reason: 'Chấm điểm rủi ro ban đầu khi tạo mới cơ sở',
        triggerEvent: 'FACILITY_CREATED',
        tx,
      });

      return {
        ...facility,
        riskScore: risk.appliedScore,
        riskLevel: risk.appliedRiskLevel,
        riskBreakdown: risk.breakdown,
      };
    });

    await this.auditService.createLog({
      userId: currentUser.id,
      action: 'CREATE_FACILITY',
      entity: 'FACILITY',
      entityId: created.id,
      afterData: {
        code: created.code,
        name: created.name,
        district: created.district,
        riskScore: created.riskScore,
        riskLevel: created.riskLevel,
      },
      ipAddress,
    });

    return created;
  }

  /**
   * Cập nhật thông tin cơ sở và tự động tính lại rủi ro FR-03 khi quy mô/loại hình đổi
   */
  async update(
    currentUser: AuthenticatedUser,
    id: string,
    dto: UpdateFacilityDto,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.facility.findFirst({
      where: { id, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Không tìm thấy cơ sở hoặc cơ sở đã bị xóa');
    }

    this.assertFacilityAccess(currentUser, existing);

    const targetDistrict = dto.district ? normalizeNfc(dto.district) : existing.district;
    if (
      dto.district &&
      currentUser.role === RoleCode.INSPECTOR &&
      !isAreaAllowed(currentUser.areaCode, targetDistrict, currentUser.role)
    ) {
      throw new ForbiddenException('Không thể chuyển cơ sở sang địa bàn ngoài phạm vi phụ trách');
    }

    if (dto.facilityTypeId && dto.facilityTypeId !== existing.facilityTypeId) {
      const facilityType = await this.prisma.facilityType.findUnique({
        where: { id: dto.facilityTypeId },
      });
      if (!facilityType) {
        throw new NotFoundException('Loại hình cơ sở mới không tồn tại');
      }
    }

    if (dto.assignedInspectorId) {
      const inspector = await this.prisma.user.findFirst({
        where: { id: dto.assignedInspectorId, deletedAt: null, isActive: true },
      });
      if (!inspector || inspector.role === RoleCode.OWNER) {
        throw new BadRequestException('Cán bộ được phân công không hợp lệ');
      }
    }

    const shouldRecalculateRisk =
      (dto.facilityTypeId !== undefined && dto.facilityTypeId !== existing.facilityTypeId) ||
      (dto.areaM2 !== undefined && dto.areaM2 !== existing.areaM2) ||
      (dto.floors !== undefined && dto.floors !== existing.floors);

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.facility.update({
        where: { id },
        data: {
          name: dto.name?.trim(),
          facilityTypeId: dto.facilityTypeId,
          address: dto.address?.trim(),
          ward: dto.ward ? normalizeNfc(dto.ward) : undefined,
          district: dto.district ? targetDistrict : undefined,
          province: dto.province ? normalizeNfc(dto.province) : undefined,
          areaM2: dto.areaM2,
          floors: dto.floors,
          builtYear: dto.builtYear,
          ownerName: dto.ownerName?.trim(),
          ownerPhone: dto.ownerPhone?.trim(),
          ownerEmail: dto.ownerEmail?.toLowerCase().trim(),
          assignedInspectorId: dto.assignedInspectorId,
          latitude: dto.latitude,
          longitude: dto.longitude,
          status: dto.status,
        },
      });

      if (!shouldRecalculateRisk) {
        return saved;
      }

      const risk = await this.riskService.recalculateFacilityRisk(id, {
        performedByUserId: currentUser.id,
        reason: 'Cập nhật thông tin loại hình/quy mô cơ sở (FR-03)',
        triggerEvent: 'FACILITY_UPDATED',
        tx,
      });

      return {
        ...saved,
        riskScore: risk.appliedScore,
        riskLevel: risk.appliedRiskLevel,
        riskBreakdown: risk.breakdown,
      };
    });

    await this.auditService.createLog({
      userId: currentUser.id,
      action: 'UPDATE_FACILITY',
      entity: 'FACILITY',
      entityId: id,
      beforeData: {
        name: existing.name,
        facilityTypeId: existing.facilityTypeId,
        district: existing.district,
        areaM2: existing.areaM2,
        floors: existing.floors,
        riskScore: existing.riskScore,
        riskLevel: existing.riskLevel,
      },
      afterData: {
        name: updated.name,
        facilityTypeId: updated.facilityTypeId,
        district: updated.district,
        areaM2: updated.areaM2,
        floors: updated.floors,
        riskScore: updated.riskScore,
        riskLevel: updated.riskLevel,
      },
      ipAddress,
    });

    return updated;
  }

  /**
   * Xóa mềm cơ sở PCCC (cập nhật deletedAt)
   */
  async remove(currentUser: AuthenticatedUser, id: string, ipAddress?: string) {
    if (currentUser.role !== RoleCode.ADMIN) {
      throw new ForbiddenException('Chỉ Quản trị viên mới có quyền xóa cơ sở');
    }

    const existing = await this.prisma.facility.findFirst({
      where: { id, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Không tìm thấy cơ sở hoặc cơ sở đã bị xóa');
    }

    const deletedAt = new Date();
    await this.prisma.facility.update({
      where: { id },
      data: { deletedAt },
    });

    await this.auditService.createLog({
      userId: currentUser.id,
      action: 'DELETE_FACILITY',
      entity: 'FACILITY',
      entityId: id,
      beforeData: { code: existing.code, name: existing.name, deletedAt: null },
      afterData: { deletedAt: deletedAt.toISOString() },
      ipAddress,
    });

    return {
      message: 'Đã xóa mềm cơ sở thành công',
      id,
      deletedAt,
    };
  }

  /**
   * Ghi đè điểm / mức rủi ro thủ công kèm lý do bắt buộc & AuditLog (FR-03)
   */
  async overrideRisk(
    currentUser: AuthenticatedUser,
    id: string,
    dto: OverrideRiskDto,
    ipAddress?: string,
  ) {
    if (currentUser.role !== RoleCode.ADMIN && currentUser.role !== RoleCode.LEADER) {
      throw new ForbiddenException('Chỉ Lãnh đạo hoặc Quản trị viên mới được ghi đè điểm rủi ro');
    }

    const existing = await this.prisma.facility.findFirst({
      where: { id, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Không tìm thấy cơ sở hoặc cơ sở đã bị xóa');
    }

    this.assertFacilityAccess(currentUser, existing);

    const keepOverride = dto.riskOverridden ?? true;
    if (!keepOverride) {
      const released = await this.prisma.$transaction(async (tx) => {
        await tx.facility.update({
          where: { id },
          data: { riskOverridden: false },
        });
        return this.riskService.recalculateFacilityRisk(id, {
          performedByUserId: currentUser.id,
          reason: `Gỡ ghi đè thủ công: ${dto.reason.trim()}`,
          triggerEvent: 'MANUAL_OVERRIDE_RELEASED',
          tx,
        });
      });

      await this.auditService.createLog({
        userId: currentUser.id,
        action: 'OVERRIDE_RISK_RELEASED',
        entity: 'FACILITY',
        entityId: id,
        beforeData: {
          riskScore: existing.riskScore,
          riskLevel: existing.riskLevel,
          riskOverridden: existing.riskOverridden,
        },
        afterData: {
          riskScore: released.appliedScore,
          riskLevel: released.appliedRiskLevel,
          riskOverridden: false,
          reason: dto.reason.trim(),
        },
        ipAddress,
      });

      return {
        id,
        riskScore: released.appliedScore,
        riskLevel: released.appliedRiskLevel,
        riskOverridden: false,
      };
    }

    let nextScore = dto.riskScore;
    if (nextScore === undefined) {
      if (this.riskService.calculateRiskLevel(existing.riskScore) === dto.riskLevel) {
        nextScore = existing.riskScore;
      } else if (dto.riskLevel === RiskLevelCode.HIGH) {
        nextScore = 80;
      } else if (dto.riskLevel === RiskLevelCode.MEDIUM) {
        nextScore = 50;
      } else {
        nextScore = 20;
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.facility.update({
        where: { id },
        data: {
          riskScore: nextScore,
          riskLevel: dto.riskLevel,
          riskOverridden: true,
        },
      });

      await tx.riskAssessment.create({
        data: {
          facilityId: id,
          score: nextScore,
          riskLevel: dto.riskLevel,
          breakdown: {
            manualOverride: true,
            previousScore: existing.riskScore,
            previousLevel: existing.riskLevel,
          } as Prisma.InputJsonValue,
          isManual: true,
          reason: dto.reason.trim(),
          assessedBy: currentUser.id,
        },
      });

      await tx.riskScoreHistory.create({
        data: {
          facilityId: id,
          scoreBefore: existing.riskScore,
          scoreAfter: nextScore,
          triggerEvent: 'MANUAL_OVERRIDE',
          changeReason: dto.reason.trim(),
        },
      });

      return saved;
    });

    await this.auditService.createLog({
      userId: currentUser.id,
      action: 'OVERRIDE_RISK',
      entity: 'FACILITY',
      entityId: id,
      beforeData: {
        riskScore: existing.riskScore,
        riskLevel: existing.riskLevel,
        riskOverridden: existing.riskOverridden,
      },
      afterData: {
        riskScore: updated.riskScore,
        riskLevel: updated.riskLevel,
        riskOverridden: true,
        reason: dto.reason.trim(),
      },
      ipAddress,
    });

    return updated;
  }
}
