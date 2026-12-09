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
  | 'RATE_LIMITED'
  | 'SERVER_ERROR'
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'CANCELED'
  | 'MALFORMED_RESPONSE'
  | 'API_ERROR'
  | 'UNKNOWN';
