import { Prisma, RiskLevelCode } from '@prisma/client';

export const PUBLIC_COMPLIANCE_STATUSES = [
  'COMPLIANT',
  'NEEDS_REMEDIATION',
  'UNINSPECTED',
] as const;
export type PublicComplianceStatus = (typeof PUBLIC_COMPLIANCE_STATUSES)[number];

export const OPEN_VIOLATION_STATUSES = ['OPEN', 'FIXING', 'OVERDUE'] as const;

export interface PublicFacilitySource {
  id: string;
  code: string;
  name: string;
  address: string;
  ward: string;
  district: string;
  latitude: number;
  longitude: number;
  riskLevel: RiskLevelCode;
  lastInspectedAt: Date | null;
  facilityType: { name: string } | null;
  _count: {
    violations: number;
    inspections: number;
  };
}

export interface PublicFacilityDto {
  id: string;
  code: string;
  name: string;
  facilityTypeName: string;
  address: string;
  ward: string;
  district: string;
  latitude: number;
  longitude: number;
  riskLevel: RiskLevelCode;
  complianceStatus: PublicComplianceStatus;
  lastInspectedAt: string | null;
}

export function derivePublicComplianceStatus(input: {
  openViolationCount: number;
  lastInspectedAt: Date | null;
  approvedInspectionCount: number;
}): PublicComplianceStatus {
  if (input.openViolationCount > 0) {
    return 'NEEDS_REMEDIATION';
  }
  if (input.lastInspectedAt !== null || input.approvedInspectionCount > 0) {
    return 'COMPLIANT';
  }
  return 'UNINSPECTED';
}

/**
 * Chuẩn hóa dữ liệu cơ sở cho Cổng Tra cứu Công khai (FR-16):
 * Chỉ giữ lại các trường được phép công bố, tuyệt đối không lộ SĐT/email/chủ sở hữu/tài liệu nội bộ.
 */
export function mapPublicFacility(source: PublicFacilitySource): PublicFacilityDto {
  const complianceStatus = derivePublicComplianceStatus({
    openViolationCount: source._count.violations,
    lastInspectedAt: source.lastInspectedAt,
    approvedInspectionCount: source._count.inspections,
  });

  return {
    id: source.id,
    code: source.code,
    name: source.name,
    facilityTypeName: source.facilityType?.name ?? '',
    address: source.address,
    ward: source.ward,
    district: source.district,
    latitude: source.latitude,
    longitude: source.longitude,
    riskLevel: source.riskLevel,
    complianceStatus,
    lastInspectedAt: source.lastInspectedAt ? source.lastInspectedAt.toISOString() : null,
  };
}

const DISTRICT_PREFIX_REGEX = /^(?:quận|huyện|thị xã|thành phố|tp)\s+(.+)$|^tp\.\s*(.+)$/i;

/**
 * Xây dựng bộ lọc quận/huyện linh hoạt giữa tên có tiền tố hành chính (VD: "Quận Bình Tân",
 * "Huyện Bình Chánh", "TP. Thủ Đức", "TP.Thủ Đức") và tên ngắn lưu trong CSDL ("Bình Tân").
 * Tự động gộp khoảng trắng thừa (VD: "Quận  1" -> "Quận 1") và dùng so khớp chính xác
 * với quận đánh số để không dính nhầm "Quận 10", "Quận 11".
 */
export function buildPublicDistrictWhere(rawDistrict: string): Prisma.FacilityWhereInput {
  const normalized = rawDistrict.normalize('NFC').trim().replace(/\s+/g, ' ');
  if (!normalized) {
    return {};
  }

  const match = DISTRICT_PREFIX_REGEX.exec(normalized);
  if (!match) {
    if (/^\d+$/.test(normalized)) {
      return {
        OR: [
          { district: { equals: normalized, mode: 'insensitive' } },
          { district: { equals: `Quận ${normalized}`, mode: 'insensitive' } },
        ],
      };
    }
    return {
      district: { contains: normalized, mode: 'insensitive' },
    };
  }

  const core = (match[1] ?? match[2] ?? '').trim();
  if (/^\d+$/.test(core)) {
    return {
      OR: [
        { district: { equals: normalized, mode: 'insensitive' } },
        { district: { equals: core, mode: 'insensitive' } },
      ],
    };
  }

  return {
    OR: [
      { district: { equals: normalized, mode: 'insensitive' } },
      { district: { contains: core, mode: 'insensitive' } },
    ],
  };
}
