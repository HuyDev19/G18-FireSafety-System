import type { RiskLevelCode } from '../../types/pccc.types';

export const EQUIPMENT_CONDITIONS = [
  'GOOD',
  'NEEDS_REPAIR',
  'NEEDS_MAINTENANCE',
  'BROKEN',
  'EXPIRED',
] as const;

export type EquipmentCondition = typeof EQUIPMENT_CONDITIONS[number];
export const EQUIPMENT_EXPIRY_STATUSES = ['VALID', 'EXPIRING_SOON', 'EXPIRED'] as const;
export type EquipmentExpiryStatus = typeof EQUIPMENT_EXPIRY_STATUSES[number];

export interface EquipmentFacilitySummary {
  id: string;
  code: string;
  name: string;
  district: string;
}

export interface Equipment {
  id: string;
  facilityId: string;
  categoryCode: string;
  name: string;
  brandModel: string | null;
  serialNo: string | null;
  quantity: number;
  locationNote: string;
  installedAt: string | null;
  lastInspectedAt: string | null;
  expiresAt: string;
  condition: EquipmentCondition;
  qrCode: string | null;
  createdAt: string;
  updatedAt: string;
  expiryStatus: EquipmentExpiryStatus;
  daysUntilExpiry: number;
  isExpired: boolean;
  isExpiringSoon: boolean;
  isOperational: boolean;
  facility?: EquipmentFacilitySummary;
}

export interface EquipmentMutationFields {
  categoryCode: string;
  name: string;
  brandModel?: string | null;
  serialNo?: string | null;
  quantity?: number;
  locationNote: string;
  installedAt?: string;
  lastInspectedAt?: string;
  expiresAt: string;
  condition?: EquipmentCondition;
  qrCode?: string | null;
}

export interface CreateEquipmentInput extends EquipmentMutationFields {
  facilityId: string;
}

export type UpdateEquipmentInput = Partial<EquipmentMutationFields>;

export interface EquipmentRiskUpdate {
  riskScore: number;
  riskLevel: RiskLevelCode;
  overriddenPreserved: boolean;
}

export interface EquipmentMutationResult {
  equipment: Equipment;
  riskUpdate?: EquipmentRiskUpdate;
}

export interface EquipmentDeleteResult {
  id: string;
  facilityId: string;
  riskUpdate: EquipmentRiskUpdate;
}

export type EquipmentFormField =
  | 'facilityId'
  | 'categoryCode'
  | 'name'
  | 'brandModel'
  | 'serialNo'
  | 'quantity'
  | 'locationNote'
  | 'installedAt'
  | 'lastInspectedAt'
  | 'expiresAt'
  | 'condition'
  | 'qrCode';

export type EquipmentFieldErrors = Partial<Record<EquipmentFormField, string>>;

export interface EquipmentMutationSuccess {
  action: 'created' | 'updated' | 'deleted';
  facilityId: string;
  equipmentId: string;
  riskUpdate?: EquipmentRiskUpdate;
}

export interface EquipmentPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface EquipmentPage {
  data: Equipment[];
  meta: EquipmentPagination;
}

export interface EquipmentComplianceFacility {
  id: string;
  code: string;
  name: string;
  district: string;
  riskScore: number;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  facilityType: {
    id: string;
    code: string;
    name: string;
    inspectionIntervalDays: number;
  } | null;
}

export type EquipmentRequirementStatus = 'COMPLIANT' | 'NEEDS_RENEWAL_OR_REPAIR' | 'MISSING';
export type EquipmentComplianceStatus = 'COMPLIANT' | 'NON_COMPLIANT' | 'NO_REQUIREMENTS';

export interface EquipmentRequirement {
  categoryCode: string;
  name: string;
  minQuantity: number;
  totalQuantity: number;
  currentValidQuantity: number;
  expiringSoonQuantity: number;
  expiredQuantity: number;
  damagedQuantity: number;
  missingQuantity: number;
  isCompliant: boolean;
  status: EquipmentRequirementStatus;
  items: Equipment[];
}

export interface EquipmentInventorySummary {
  totalRecords: number;
  totalQuantity: number;
  validQuantity: number;
  expiringSoonQuantity: number;
  expiredQuantity: number;
  damagedQuantity: number;
  expiringSoonRecords: number;
  expiredRecords: number;
  damagedRecords: number;
}

export interface EquipmentCompliance {
  facility: EquipmentComplianceFacility;
  isCompliant: boolean;
  overallStatus: EquipmentComplianceStatus;
  complianceRate: number;
  totalRequiredCategories: number;
  compliantCategories: number;
  totalRequiredQuantity: number;
  totalValidRequiredQuantity: number;
  totalMissingQuantity: number;
  requiredItems: EquipmentRequirement[];
  extraEquipments: Equipment[];
  inventorySummary: EquipmentInventorySummary;
}

export interface EquipmentQuery {
  page?: number;
  limit?: number;
  search?: string;
  facilityId?: string;
  condition?: EquipmentCondition;
  expiringWithinDays?: number;
  includeExpired?: boolean;
  expiredOnly?: boolean;
  expiryStatus?: EquipmentExpiryStatus;
}

export type FacilityEquipmentQuery = Omit<EquipmentQuery, 'facilityId'>;

export type EquipmentErrorCode =
  | 'BAD_REQUEST'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'SERVER_ERROR'
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'CANCELED'
  | 'MALFORMED_RESPONSE'
  | 'SESSION_CHANGED'
  | 'API_ERROR'
  | 'UNKNOWN';
