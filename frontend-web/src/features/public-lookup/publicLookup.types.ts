import type { RiskLevelCode } from '../../types/pccc.types';

export type PublicFacilityStatus = 'ACTIVE' | 'SUSPENDED' | 'CLOSED';
export type PublicComplianceStatus = 'COMPLIANT' | 'NEEDS_REMEDIATION' | 'UNINSPECTED';

/**
 * Chỉ chứa các trường công khai cho người dân (FR-16).
 * Tuyệt đối không khai báo hay hiển thị ownerName, ownerPhone, ownerEmail, ownerUserId, assignedInspectorId.
 */
export interface PublicFacilitySummary {
  id?: string;
  code: string;
  name: string;
  facilityTypeName: string;
  address: string;
  ward: string;
  district: string;
  province: string;
  riskLevel: RiskLevelCode;
  status: PublicFacilityStatus;
  complianceStatus?: PublicComplianceStatus;
  lastInspectedAt: string | null;
  latitude?: number | null;
  longitude?: number | null;
  openViolationCount?: number;
  approvedInspectionCount?: number;
}

export interface PublicFacilitySearchParams {
  search?: string;
  district?: string;
  riskLevel?: RiskLevelCode | '';
  page?: number;
  limit?: number;
}

export interface PublicFacilitySearchResult {
  items: PublicFacilitySummary[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  source: 'live' | 'demo';
}

export type PublicPc03VerifyResult =
  | {
      state: 'valid';
      pdfHash: string;
      facilityCode: string;
      facilityName: string;
      district: string;
      result: 'PASSED' | 'CONDITIONAL' | 'FAILED' | string;
      approvedAt: string | null;
      inspectingAgencyName?: string | null;
      score?: number | null;
      criteriaSummary?: {
        total: number;
        passCount: number;
        failCount: number;
        naCount: number;
      };
    }
  | {
      state: 'invalid';
      pdfHash: string;
      verificationStatus?: 'INVALID_FORMAT' | 'NOT_FOUND' | 'TAMPERED';
      message: string;
    }
  | {
      state: 'pending_api';
      pdfHash: string;
      message: string;
    }
  | {
      state: 'malformed';
      message: string;
    };

export const HCMC_PUBLIC_DISTRICTS: readonly string[] = [
  'Quận 1',
  'Quận 3',
  'Quận 7',
  'Quận Bình Tân',
  'Quận Bình Thạnh',
  'Quận Gò Vấp',
  'Quận Tân Bình',
  'TP. Thủ Đức',
  'Huyện Bình Chánh',
];

/**
 * Dữ liệu công khai minh họa dùng khi Backend chưa gộp endpoint /api/public/facilities.
 * Hoàn toàn không chứa thông tin nhạy cảm của chủ cơ sở.
 */
export const DEMO_PUBLIC_FACILITIES: readonly PublicFacilitySummary[] = [
  {
    code: 'CS-HCM-BTA-001',
    name: 'Công ty CP Sản xuất Nhựa Duy Tân',
    facilityTypeName: 'Nhà máy, Nhà xưởng Sản xuất Công nghiệp',
    address: '298 Hồ Học Lãm',
    ward: 'Phường An Lạc',
    district: 'Quận Bình Tân',
    province: 'TP. Hồ Chí Minh',
    riskLevel: 'HIGH',
    status: 'ACTIVE',
    lastInspectedAt: '2026-11-19T08:00:00.000Z',
    latitude: 10.7292,
    longitude: 106.6097,
    openViolationCount: 1,
  },
  {
    code: 'CS-HCM-Q1-001',
    name: 'Khách sạn Rex Sài Gòn',
    facilityTypeName: 'Khách sạn',
    address: '141 Nguyễn Huệ',
    ward: 'Phường Bến Nghé',
    district: 'Quận 1',
    province: 'TP. Hồ Chí Minh',
    riskLevel: 'MEDIUM',
    status: 'ACTIVE',
    lastInspectedAt: '2026-10-28T02:30:00.000Z',
    latitude: 10.7757,
    longitude: 106.7011,
    openViolationCount: 0,
  },
  {
    code: 'CS-HCM-Q1-002',
    name: 'Trung tâm Thương mại Vincom Center Đồng Khởi',
    facilityTypeName: 'Trung tâm Thương mại, Siêu thị',
    address: '72 Lê Thánh Tôn',
    ward: 'Phường Bến Nghé',
    district: 'Quận 1',
    province: 'TP. Hồ Chí Minh',
    riskLevel: 'MEDIUM',
    status: 'ACTIVE',
    lastInspectedAt: '2026-10-15T01:30:00.000Z',
    latitude: 10.7781,
    longitude: 106.7019,
    openViolationCount: 0,
  },
  {
    code: 'CS-HCM-Q3-001',
    name: 'Tòa nhà Văn phòng Centec Tower',
    facilityTypeName: 'Tòa nhà Văn phòng làm việc',
    address: '72–74 Nguyễn Thị Minh Khai',
    ward: 'Phường Võ Thị Sáu',
    district: 'Quận 3',
    province: 'TP. Hồ Chí Minh',
    riskLevel: 'LOW',
    status: 'ACTIVE',
    lastInspectedAt: '2026-11-02T02:00:00.000Z',
    latitude: 10.7824,
    longitude: 106.6974,
    openViolationCount: 0,
  },
  {
    code: 'CS-HCM-Q7-001',
    name: 'Trung tâm Thương mại SC VivoCity',
    facilityTypeName: 'Trung tâm Thương mại, Siêu thị',
    address: '1058 Nguyễn Văn Linh',
    ward: 'Phường Tân Phong',
    district: 'Quận 7',
    province: 'TP. Hồ Chí Minh',
    riskLevel: 'MEDIUM',
    status: 'ACTIVE',
    lastInspectedAt: '2026-11-05T03:00:00.000Z',
    latitude: 10.7295,
    longitude: 106.7037,
    openViolationCount: 0,
  },
  {
    code: 'CS-HCM-TD-001',
    name: 'Karaoke Rio Thủ Đức',
    facilityTypeName: 'Cơ sở Karaoke, Vũ trường, Quán Bar',
    address: '128 Võ Văn Ngân',
    ward: 'Phường Bình Thọ',
    district: 'TP. Thủ Đức',
    province: 'TP. Hồ Chí Minh',
    riskLevel: 'HIGH',
    status: 'ACTIVE',
    lastInspectedAt: '2026-10-20T01:30:00.000Z',
    latitude: 10.8507,
    longitude: 106.7628,
    openViolationCount: 1,
  },
  {
    code: 'CS-HCM-BT-001',
    name: 'Chung cư Vinhomes Central Park (Tòa Landmark 1)',
    facilityTypeName: 'Nhà chung cư, Nhà tập thể cao tầng',
    address: '208 Nguyễn Hữu Cảnh',
    ward: 'Phường 22',
    district: 'Quận Bình Thạnh',
    province: 'TP. Hồ Chí Minh',
    riskLevel: 'LOW',
    status: 'ACTIVE',
    lastInspectedAt: '2026-11-10T02:00:00.000Z',
    latitude: 10.7951,
    longitude: 106.7218,
    openViolationCount: 0,
  },
  {
    code: 'CS-HCM-TB-001',
    name: 'Kho Hóa chất & Vật liệu Công nghiệp Cộng Hòa',
    facilityTypeName: 'Kho hàng hóa, Hóa chất, Vật liệu dễ cháy',
    address: '364 Cộng Hòa',
    ward: 'Phường 13',
    district: 'Quận Tân Bình',
    province: 'TP. Hồ Chí Minh',
    riskLevel: 'HIGH',
    status: 'SUSPENDED',
    lastInspectedAt: '2026-11-01T01:30:00.000Z',
    latitude: 10.8017,
    longitude: 106.6414,
    openViolationCount: 2,
  },
];
