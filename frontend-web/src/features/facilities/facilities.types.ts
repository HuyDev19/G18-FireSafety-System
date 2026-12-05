import type { FacilityStatus, RiskLevelCode } from '../../types/pccc.types';

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

export interface FacilityType {
  id: string;
  code: string;
  name: string;
  // List relations contain fewer fields than /facilities/types and detail relations.
  baseRiskScore?: number;
  inspectionIntervalDays?: number;
  requiredEquipments?: JsonValue;
}

export interface FacilityInspector {
  id: string;
  fullName: string;
  email: string;
  phone?: string | null;
  areaCode?: string | null;
}

export interface FacilityOwner {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  isActive: boolean;
}

export interface FacilityRecord {
  id: string;
  code: string;
  name: string;
  facilityTypeId: string;
  facilityTypeName: string;
  facilityType: FacilityType;
  address: string;
  ward: string;
  district: string;
  province: string;
  areaM2: number;
  floors: number;
  builtYear: number | null;
  ownerName: string;
  ownerPhone: string;
  ownerEmail: string | null;
  ownerUserId: string | null;
  assignedInspectorId: string | null;
  assignedInspector: FacilityInspector | null;
  latitude: number;
  longitude: number;
  riskScore: number;
  riskLevel: RiskLevelCode;
  riskOverridden: boolean;
  status: FacilityStatus;
  lastInspectedAt: string | null;
  nextInspectionDue: string | null;
  hasOpenViolation: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FacilityListItem extends FacilityRecord {
  openViolationCount: number;
  equipmentCount: number;
  incidentCount: number;
  documentCount: number;
}

export interface FacilityCounts {
  equipments: number;
  violations: number;
  incidents: number;
  documents: number;
  /** Scheduled inspections, not completed inspection reports. */
  schedules: number;
}

export interface FacilityRiskAssessment {
  id: string;
  facilityId: string;
  score: number;
  riskLevel: RiskLevelCode;
  breakdown: JsonValue;
  isManual: boolean;
  reason: string | null;
  assessedBy: string | null;
  assessedAt: string;
}

export interface FacilityDetail extends FacilityRecord {
  ownerUser: FacilityOwner | null;
  counts: FacilityCounts;
  riskAssessments?: FacilityRiskAssessment[];
}

export interface FacilitiesQuery {
  page?: number;
  limit?: number;
  search?: string;
  district?: string;
  ward?: string;
  facilityTypeId?: string;
  riskLevel?: RiskLevelCode | '';
  status?: FacilityStatus | '';
  /** Only true enables these filters; false is omitted. */
  hasOpenViolation?: boolean;
  overdueInspection?: boolean;
}

export interface FacilitiesPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/** Returned only after successful envelope and data validation. Failures reject. */
export interface FacilitiesApiResult<T> {
  data: T;
}

export interface FacilitiesPage extends FacilitiesApiResult<FacilityListItem[]> {
  meta: FacilitiesPagination;
}

export type FacilitiesErrorCode =
  | 'BAD_REQUEST' | 'UNAUTHORIZED' | 'FORBIDDEN' | 'NOT_FOUND' | 'RATE_LIMITED'
  | 'SERVER_ERROR' | 'NETWORK_ERROR' | 'TIMEOUT' | 'CANCELED'
  | 'MALFORMED_RESPONSE' | 'API_ERROR' | 'UNKNOWN';

/** Linked checklist score is separate from the facility risk score. */
export interface FacilityRiskHistoryInspection {
  id: string;
  score: number;
  result: string;
  submittedAt: string | null;
  approvedAt: string | null;
}

export interface FacilityRiskHistory {
  id: string;
  facilityId: string;
  inspectionId: string | null;
  scoreBefore: number;
  scoreAfter: number;
  triggerEvent: string;
  changeReason: string | null;
  recordedAt: string;
  inspection: FacilityRiskHistoryInspection | null;
}
