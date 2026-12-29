import type { RiskLevelCode, RoleCode } from '../../../types/pccc.types';

export const statusLabels = {
  OPEN: 'Cần khắc phục', FIXING: 'Chờ nghiệm thu', RESOLVED: 'Đã nghiệm thu', OVERDUE: 'Quá hạn',
} as const;
export const severityLabels = { MINOR: 'Nhẹ', MAJOR: 'Nghiêm trọng', CRITICAL: 'Đặc biệt nghiêm trọng' } as const;
export const riskLabels: Record<RiskLevelCode, string> = { LOW: 'Thấp', MEDIUM: 'Trung bình', HIGH: 'Cao' };
export const roleLabels: Record<RoleCode, string> = {
  ADMIN: 'Quản trị viên', LEADER: 'Lãnh đạo', INSPECTOR: 'Cán bộ kiểm tra', OWNER: 'Chủ cơ sở',
};
export const officerRoles: readonly RoleCode[] = ['ADMIN', 'LEADER', 'INSPECTOR'];
export type ViolationStatus = keyof typeof statusLabels;
export type Severity = keyof typeof severityLabels;
export type Decision = 'APPROVED' | 'REJECTED';

export function getOverdueDays(deadline: string, now = Date.now()): number {
  const diff = now - Date.parse(deadline);
  if (!Number.isFinite(diff) || diff <= 0) return 0;
  return Math.max(1, Math.floor(diff / 86_400_000));
}

export interface FacilityChoice { id: string; code: string; name: string }
export interface Violation {
  id: string;
  facility: FacilityChoice;
  description: string;
  actionTaken: string | null;
  legalBasis: string | null;
  resolutionNote: string | null;
  status: ViolationStatus;
  severity: Severity;
  deadline: string;
  createdAt: string;
  /** Backend bổ sung ở Tuần 10 (Violation.criteriaId); hiện API chưa trả. */
  criteria?: { groupName: string } | null;
}
export interface Evidence {
  id: string;
  fileName: string;
  fileSize: number;
  presignedUrl: string;
  expiresInSeconds: number;
  uploadedBy: { id: string; fullName: string };
  uploadedByRole: RoleCode;
  uploadedAt: string;
  note: string | null;
}
export interface ViolationDetail extends Violation {
  inspectionId: string | null;
  createdAt: string;
  resolvedAt: string | null;
  evidences: Evidence[];
}
export interface RiskChange {
  scoreBefore: number;
  scoreAfter: number;
  riskLevel: RiskLevelCode;
  overriddenPreserved: boolean;
}
export interface Page<T> {
  data: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}
export interface ViolationFilters { status: string; severity: string; facilityId?: string; page: number }

export const incidentLabels = {
  FIRE: 'Cháy nổ', ELECTRICAL: 'Sự cố điện', LEAK: 'Rò rỉ', FALSE_ALARM: 'Báo cháy giả', OTHER: 'Khác',
} as const;
export type IncidentType = keyof typeof incidentLabels;
export const incidentCreatorRoles: readonly RoleCode[] = ['ADMIN', 'INSPECTOR'];
export interface Incident {
  id: string; facility: FacilityChoice; incidentType: IncidentType; occurredAt: string;
  description: string; casualties: number; damageEstimate: number;
}
export interface IncidentInput {
  facilityId: string; incidentType: IncidentType; occurredAt: string; description: string;
  casualties: number; damageEstimate: number; cause?: string; handling?: string;
}
