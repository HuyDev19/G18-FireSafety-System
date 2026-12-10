import type { FacilityStatus, RiskLevelCode } from '../../types/pccc.types';

export interface GisFacilityPoint {
  id: string;
  code: string;
  name: string;
  address?: string;
  ward?: string;
  district: string;
  latitude: number;
  longitude: number;
  riskLevel: RiskLevelCode;
  riskScore: number;
  status?: FacilityStatus;
  hasOpenViolation?: boolean;
  nextInspectionDue?: string | null;
}

export function isFacilityOverdue(
  facility: Pick<GisFacilityPoint, 'nextInspectionDue'>,
  nowMs: number = Date.now(),
): boolean {
  if (!facility.nextInspectionDue) return false;
  const dueMs = Date.parse(facility.nextInspectionDue);
  return Number.isFinite(dueMs) && dueMs < nowMs;
}

/**
 * Dữ liệu mẫu fallback khi chưa kết nối được API Backend hoặc chưa đăng nhập.
 */
export const DEMO_GIS_FACILITIES: GisFacilityPoint[] = [
  {
    id: 'a0000000-0000-4000-8000-000000000001',
    code: 'CS-HCM-BTA-001',
    name: 'Công ty Cổ Phần Sản Xuất Nhựa Duy Tân',
    address: '298 Hồ Học Lãm, An Lạc',
    ward: 'An Lạc',
    district: 'Bình Tân',
    latitude: 10.7285,
    longitude: 106.6121,
    riskLevel: 'HIGH',
    riskScore: 66,
    hasOpenViolation: true,
  },
  {
    id: 'fac-001',
    code: 'CS-Q1-001',
    name: 'Tòa nhà Saigon Tower & TTTM Vincom Center',
    address: '72 Lê Thánh Tôn, Bến Nghé',
    ward: 'Bến Nghé',
    district: 'Quận 1',
    latitude: 10.7781,
    longitude: 106.7022,
    riskLevel: 'HIGH',
    riskScore: 82,
    hasOpenViolation: true,
  },
  {
    id: 'fac-002',
    code: 'CS-Q1-002',
    name: 'Khách sạn Caravelle Saigon',
    address: '19-23 Lam Sơn, Bến Nghé',
    ward: 'Bến Nghé',
    district: 'Quận 1',
    latitude: 10.7766,
    longitude: 106.7032,
    riskLevel: 'MEDIUM',
    riskScore: 54,
    hasOpenViolation: false,
  },
  {
    id: 'fac-003',
    code: 'CS-Q3-001',
    name: 'Bệnh viện Tai Mũi Họng TP.HCM',
    address: '155B Trần Quốc Thảo, Phường 9',
    ward: 'Phường 9',
    district: 'Quận 3',
    latitude: 10.7854,
    longitude: 106.6853,
    riskLevel: 'LOW',
    riskScore: 28,
    hasOpenViolation: false,
  },
  {
    id: 'fac-004',
    code: 'CS-Q7-001',
    name: 'Trung tâm Hội chợ và Triển lãm Sài Gòn (SECC)',
    address: '799 Nguyễn Văn Linh, Tân Phú',
    ward: 'Tân Phú',
    district: 'Quận 7',
    latitude: 10.7303,
    longitude: 106.7219,
    riskLevel: 'MEDIUM',
    riskScore: 61,
    hasOpenViolation: false,
  },
  {
    id: 'fac-005',
    code: 'CS-Q7-002',
    name: 'Kho vận & Nhà xưởng Tân Thuận',
    address: 'Đường Tân Thuận, KCX Tân Thuận',
    ward: 'Tân Thuận Đông',
    district: 'Quận 7',
    latitude: 10.7588,
    longitude: 106.7352,
    riskLevel: 'HIGH',
    riskScore: 88,
    hasOpenViolation: true,
  },
  {
    id: 'fac-006',
    code: 'CS-TD-001',
    name: 'Nhà máy Sản xuất Điện tử Samsung HCMC CE Complex',
    address: 'Khu Công nghệ cao, Tăng Nhơn Phú B',
    ward: 'Tăng Nhơn Phú B',
    district: 'TP. Thủ Đức',
    latitude: 10.8495,
    longitude: 106.7915,
    riskLevel: 'MEDIUM',
    riskScore: 48,
    hasOpenViolation: false,
  },
  {
    id: 'fac-007',
    code: 'CS-TD-002',
    name: 'Tổng kho Xăng dầu Cát Lái',
    address: 'Đường K1, Cảng Cát Lái, Thạnh Mỹ Lợi',
    ward: 'Thạnh Mỹ Lợi',
    district: 'TP. Thủ Đức',
    latitude: 10.7622,
    longitude: 106.7891,
    riskLevel: 'HIGH',
    riskScore: 94,
    hasOpenViolation: true,
  },
  {
    id: 'fac-008',
    code: 'CS-BT-001',
    name: 'Chợ đầu mối Nông sản Bình Điền',
    address: 'Đại lộ Nguyễn Văn Linh, Khu phố 6',
    ward: 'Phường 7',
    district: 'Quận 8',
    latitude: 10.7102,
    longitude: 106.6214,
    riskLevel: 'HIGH',
    riskScore: 79,
    hasOpenViolation: true,
  },
  {
    id: 'fac-009',
    code: 'CS-BT-002',
    name: 'Trường Đại học GTVT TP.HCM (Cơ sở 3)',
    address: '70 Tô Ký, Tân Chánh Hiệp',
    ward: 'Tân Chánh Hiệp',
    district: 'Quận 12',
    latitude: 10.8657,
    longitude: 106.6184,
    riskLevel: 'LOW',
    riskScore: 22,
    hasOpenViolation: false,
  },
];
