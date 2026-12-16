import { RiskLevelCode } from '@prisma/client';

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
