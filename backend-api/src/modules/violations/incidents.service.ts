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
import { RiskService } from '../facilities/risk.service';
import { CreateIncidentDto } from './dto/create-incident.dto';
import { QueryIncidentsDto } from './dto/query-incidents.dto';
import { assertViolationAccess, buildIncidentScope } from './violation-scope';

const FACILITY_SELECT = {
  id: true,
  code: true,
  name: true,
  district: true,
} as const;

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function parseEndOfRange(value: string): Date {
  return DATE_ONLY_REGEX.test(value)
    ? new Date(`${value}T23:59:59.999Z`)
    : new Date(value);
}

@Injectable()
export class IncidentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly riskService: RiskService,
  ) {}

  async findAll(currentUser: AuthenticatedUser, query: QueryIncidentsDto) {
    if (currentUser.role === RoleCode.OWNER) {
      throw new ForbiddenException('Chủ cơ sở không có quyền xem danh sách sự cố');
    }
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 20));
    const where: Prisma.IncidentWhereInput = { ...buildIncidentScope(currentUser) };
    if (query.facilityId) where.facilityId = query.facilityId;
    if (query.incidentType) where.incidentType = query.incidentType;
    if (query.fromDate || query.toDate) {
      where.occurredAt = {
        ...(query.fromDate ? { gte: new Date(query.fromDate) } : {}),
        ...(query.toDate ? { lte: parseEndOfRange(query.toDate) } : {}),
      };
    }

    const [items, total] = await Promise.all([
      this.prisma.incident.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { occurredAt: 'desc' },
        include: { facility: { select: FACILITY_SELECT } },
      }),
      this.prisma.incident.count({ where }),
    ]);

    return {
      data: items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async create(
    currentUser: AuthenticatedUser,
    dto: CreateIncidentDto,
    ipAddress?: string,
    now: Date = new Date(),
  ) {
    if (currentUser.role === RoleCode.OWNER) {
      throw new ForbiddenException('Chủ cơ sở không có quyền ghi nhận sự cố');
    }
    const description = dto.description?.trim();
    if (!description) {
      throw new BadRequestException('Mô tả sự cố không được để trống');
    }
    const occurredAt = dto.occurredAt ? new Date(dto.occurredAt) : now;
    if (occurredAt.getTime() > now.getTime()) {
      throw new BadRequestException(
        'Thời điểm xảy ra sự cố không được ở tương lai',
      );
    }

    const facility = await this.prisma.facility.findFirst({
      where: { id: dto.facilityId, deletedAt: null },
      select: {
        id: true,
        district: true,
        ownerUserId: true,
        assignedInspectorId: true,
        deletedAt: true,
        riskScore: true,
        riskLevel: true,
      },
    });
    if (!facility) {
      throw new NotFoundException('Không tìm thấy cơ sở PCCC');
    }
    assertViolationAccess(currentUser, facility, 'Không tìm thấy cơ sở PCCC');

    const incidentType = dto.incidentType ?? 'OTHER';
    const result = await this.prisma.$transaction(async (tx) => {
      const incident = await tx.incident.create({
        data: {
          facilityId: dto.facilityId,
          occurredAt,
          incidentType,
          description,
          casualties: dto.casualties ?? 0,
          damageEstimate: dto.damageEstimate ?? 0,
          cause: dto.cause?.trim() || null,
          handling: dto.handling?.trim() || null,
          imageUrls: dto.imageUrls ?? [],
        },
        include: { facility: { select: FACILITY_SELECT } },
      });
      if (incidentType !== 'FIRE') {
        return { incident, risk: null };
      }
      const recalc = await this.riskService.recalculateFacilityRisk(
        dto.facilityId,
        {
          tx,
          performedByUserId: currentUser.id,
          reason: 'Ghi nhận sự cố cháy nổ',
          triggerEvent: 'INCIDENT_REPORTED',
        },
      );
      return {
        incident,
        risk: {
          scoreBefore: facility.riskScore,
          scoreAfter: recalc.appliedScore,
          levelBefore: facility.riskLevel,
          levelAfter: recalc.appliedRiskLevel,
        },
      };
    });

    await this.auditService.createLog({
      userId: currentUser.id,
      action: 'CREATE_INCIDENT',
      entity: 'INCIDENT',
      entityId: result.incident.id,
      afterData: {
        facilityId: dto.facilityId,
        incidentType,
        performedBy: currentUser.id,
        ...(result.risk
          ? {
              scoreBefore: result.risk.scoreBefore,
              scoreAfter: result.risk.scoreAfter,
            }
          : {}),
      },
      ipAddress,
    });

    return result;
  }
}
