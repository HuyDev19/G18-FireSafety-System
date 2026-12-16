import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { buildInspectionHash } from '../inspections/inspection-rules';
import { QueryPublicFacilitiesDto } from './dto/query-public-facilities.dto';
import {
  OPEN_VIOLATION_STATUSES,
  PublicFacilityDto,
  derivePublicComplianceStatus,
  mapPublicFacility,
} from './public.rules';

const SHA256_HEX_REGEX = /^[0-9a-f]{64}$/;

const PUBLIC_FACILITY_SELECT = {
  id: true,
  code: true,
  name: true,
  address: true,
  ward: true,
  district: true,
  latitude: true,
  longitude: true,
  riskLevel: true,
  lastInspectedAt: true,
  facilityType: {
    select: {
      name: true,
    },
  },
  _count: {
    select: {
      violations: {
        where: {
          status: { in: [...OPEN_VIOLATION_STATUSES] },
        },
      },
      inspections: {
        where: {
          status: 'APPROVED',
        },
      },
    },
  },
} satisfies Prisma.FacilitySelect;

export type Pc03VerificationStatus =
  | 'VALID'
  | 'INVALID_FORMAT'
  | 'NOT_FOUND'
  | 'TAMPERED';

@Injectable()
export class PublicService {
  constructor(private readonly prisma: PrismaService) {}

  async findFacilities(query: QueryPublicFacilitiesDto): Promise<{
    data: PublicFacilityDto[];
    meta: { page: number; limit: number; total: number; totalPages: number };
  }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const conditions: Prisma.FacilityWhereInput[] = [{ deletedAt: null }];

    if (query.search?.trim()) {
      const search = query.search.trim();
      // Tuyệt đối không tìm kiếm theo ownerName / ownerPhone / ownerEmail để tránh rò rỉ hoặc dò tìm PII công dân
      conditions.push({
        OR: [
          { code: { contains: search, mode: 'insensitive' } },
          { name: { contains: search, mode: 'insensitive' } },
          { address: { contains: search, mode: 'insensitive' } },
          { district: { contains: search, mode: 'insensitive' } },
          { ward: { contains: search, mode: 'insensitive' } },
        ],
      });
    }

    if (query.district?.trim()) {
      conditions.push({
        district: { contains: query.district.trim(), mode: 'insensitive' },
      });
    }

    if (query.ward?.trim()) {
      conditions.push({
        ward: { contains: query.ward.trim(), mode: 'insensitive' },
      });
    }

    if (query.facilityTypeId) {
      conditions.push({ facilityTypeId: query.facilityTypeId });
    }

    if (query.riskLevel) {
      conditions.push({ riskLevel: query.riskLevel });
    }

    if (query.complianceStatus === 'NEEDS_REMEDIATION') {
      conditions.push({
        violations: {
          some: {
            status: { in: [...OPEN_VIOLATION_STATUSES] },
          },
        },
      });
    } else if (query.complianceStatus === 'COMPLIANT') {
      conditions.push({
        violations: {
          none: {
            status: { in: [...OPEN_VIOLATION_STATUSES] },
          },
        },
        OR: [
          { lastInspectedAt: { not: null } },
          { inspections: { some: { status: 'APPROVED' } } },
        ],
      });
    } else if (query.complianceStatus === 'UNINSPECTED') {
      conditions.push({
        violations: {
          none: {
            status: { in: [...OPEN_VIOLATION_STATUSES] },
          },
        },
        lastInspectedAt: null,
        inspections: {
          none: {
            status: 'APPROVED',
          },
        },
      });
    }

    const where: Prisma.FacilityWhereInput =
      conditions.length === 1 ? conditions[0] : { AND: conditions };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.facility.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ updatedAt: 'desc' }, { code: 'asc' }],
        select: PUBLIC_FACILITY_SELECT,
      }),
      this.prisma.facility.count({ where }),
    ]);

    return {
      data: rows.map(mapPublicFacility),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findFacilityById(id: string) {
    const facility = await this.prisma.facility.findFirst({
      where: { id, deletedAt: null },
      select: {
        ...PUBLIC_FACILITY_SELECT,
        province: true,
        status: true,
      },
    });

    if (!facility) {
      throw new NotFoundException('Không tìm thấy thông tin cơ sở công khai');
    }

    return {
      ...mapPublicFacility(facility),
      province: facility.province,
      status: facility.status,
      openViolationCount: facility._count.violations,
      approvedInspectionCount: facility._count.inspections,
      complianceStatus: derivePublicComplianceStatus({
        openViolationCount: facility._count.violations,
        lastInspectedAt: facility.lastInspectedAt,
        approvedInspectionCount: facility._count.inspections,
      }),
    };
  }

  async verifyPc03ByHash(rawPdfHash?: string) {
    if (!rawPdfHash || !rawPdfHash.trim()) {
      throw new BadRequestException('Vui lòng cung cấp mã xác thực biên bản (pdfHash)');
    }

    const pdfHash = rawPdfHash.trim().toLowerCase();
    const verifiedAt = new Date().toISOString();

    if (!SHA256_HEX_REGEX.test(pdfHash)) {
      return {
        valid: false,
        verificationStatus: 'INVALID_FORMAT' as Pc03VerificationStatus,
        message: 'Mã xác thực SHA-256 không đúng định dạng (yêu cầu đúng 64 ký tự hex).',
        pdfHash,
        verifiedAt,
        inspection: null,
      };
    }

    const inspection = await this.prisma.inspection.findFirst({
      where: {
        pdfHash,
        status: 'APPROVED',
        facility: {
          deletedAt: null,
        },
      },
      select: {
        id: true,
        scheduleId: true,
        facilityId: true,
        status: true,
        result: true,
        score: true,
        conclusion: true,
        startedAt: true,
        finishedAt: true,
        approvedAt: true,
        pdfHash: true,
        parentAgencyName: true,
        inspectingAgencyName: true,
        inspector: {
          select: {
            fullName: true,
          },
        },
        approvedBy: {
          select: {
            fullName: true,
          },
        },
        facility: {
          select: {
            id: true,
            code: true,
            name: true,
            address: true,
            ward: true,
            district: true,
            facilityType: {
              select: {
                name: true,
              },
            },
          },
        },
        items: {
          select: {
            criteriaId: true,
            result: true,
            note: true,
          },
        },
      },
    });

    if (!inspection) {
      return {
        valid: false,
        verificationStatus: 'NOT_FOUND' as Pc03VerificationStatus,
        message:
          'Mã xác thực không hợp lệ hoặc biên bản PC03 không tồn tại / chưa được phê duyệt.',
        pdfHash,
        verifiedAt,
        inspection: null,
      };
    }

    if (inspection.approvedAt) {
      const expectedHash = buildInspectionHash({
        id: inspection.id,
        approvedAt: inspection.approvedAt.toISOString(),
        facilityId: inspection.facilityId,
        scheduleId: inspection.scheduleId,
        conclusion: inspection.conclusion ?? null,
        items: inspection.items.map((item) => ({
          criteriaId: item.criteriaId,
          result: item.result,
          note: item.note ?? null,
        })),
      });

      if (expectedHash !== inspection.pdfHash) {
        return {
          valid: false,
          verificationStatus: 'TAMPERED' as Pc03VerificationStatus,
          message:
            'Chữ ký xác thực biên bản PC03 không khớp với dữ liệu gốc (có dấu hiệu chỉnh sửa giả mạo).',
          pdfHash,
          verifiedAt,
          inspection: null,
        };
      }
    }

    let passCount = 0;
    let failCount = 0;
    let naCount = 0;
    for (const item of inspection.items) {
      if (item.result === 'PASS') passCount += 1;
      else if (item.result === 'FAIL') failCount += 1;
      else if (item.result === 'NA') naCount += 1;
    }

    return {
      valid: true,
      verificationStatus: 'VALID' as Pc03VerificationStatus,
      message: 'Biên bản kiểm tra PC03 hợp lệ và còn nguyên vẹn dữ liệu.',
      pdfHash,
      verifiedAt,
      inspection: {
        id: inspection.id,
        status: inspection.status,
        result: inspection.result,
        score: inspection.score,
        conclusion: inspection.conclusion,
        startedAt: inspection.startedAt.toISOString(),
        finishedAt: inspection.finishedAt ? inspection.finishedAt.toISOString() : null,
        approvedAt: inspection.approvedAt ? inspection.approvedAt.toISOString() : null,
        parentAgencyName: inspection.parentAgencyName,
        inspectingAgencyName: inspection.inspectingAgencyName,
        inspectorName: inspection.inspector?.fullName ?? null,
        approvedByName: inspection.approvedBy?.fullName ?? null,
        facility: {
          id: inspection.facility.id,
          code: inspection.facility.code,
          name: inspection.facility.name,
          address: inspection.facility.address,
          ward: inspection.facility.ward,
          district: inspection.facility.district,
          facilityTypeName: inspection.facility.facilityType?.name ?? '',
        },
        criteriaSummary: {
          total: inspection.items.length,
          passCount,
          failCount,
          naCount,
        },
      },
    };
  }
}
