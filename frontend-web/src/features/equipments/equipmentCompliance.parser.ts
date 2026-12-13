import type {
  Equipment,
  EquipmentCompliance,
  EquipmentComplianceStatus,
  EquipmentInventorySummary,
  EquipmentRequirement,
} from './equipments.types';

type EquipmentParser = (value: unknown) => Equipment;

function malformed(): never {
  const error = new Error('Invalid equipment compliance response');
  error.name = 'MalformedEquipmentComplianceResponseError';
  throw error;
}

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return malformed();
  return value as Record<string, unknown>;
}

function text(value: unknown, required = false): string {
  if (typeof value !== 'string' || (required && !value.trim())) return malformed();
  return value;
}

function integer(value: unknown, minimum = 0): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum) return malformed();
  return value;
}

function boolean(value: unknown): boolean {
  return typeof value === 'boolean' ? value : malformed();
}

function array<T>(value: unknown, parse: (item: unknown) => T): T[] {
  return Array.isArray(value) ? value.map(parse) : malformed();
}

function parseFacilityType(value: unknown): EquipmentCompliance['facility']['facilityType'] {
  if (value === null) return null;
  const item = record(value);
  return {
    id: text(item.id, true),
    code: text(item.code, true),
    name: text(item.name, true),
    inspectionIntervalDays: integer(item.inspectionIntervalDays, 1),
  };
}

function parseFacility(value: unknown, expectedId: string): EquipmentCompliance['facility'] {
  const item = record(value);
  const id = text(item.id, true);
  if (id.toLowerCase() !== expectedId.toLowerCase()) return malformed();
  const riskLevel = item.riskLevel;
  if (riskLevel !== 'LOW' && riskLevel !== 'MEDIUM' && riskLevel !== 'HIGH') return malformed();
  return {
    id,
    code: text(item.code, true),
    name: text(item.name, true),
    district: text(item.district),
    riskScore: integer(item.riskScore),
    riskLevel,
    facilityType: parseFacilityType(item.facilityType),
  };
}

function parseRequirement(value: unknown, parseEquipment: EquipmentParser): EquipmentRequirement {
  const item = record(value);
  const status = item.status;
  if (status !== 'COMPLIANT' && status !== 'NEEDS_RENEWAL_OR_REPAIR' && status !== 'MISSING') return malformed();

  const minQuantity = integer(item.minQuantity, 1);
  const totalQuantity = integer(item.totalQuantity);
  const currentValidQuantity = integer(item.validQuantity);
  const missingQuantity = integer(item.missingQuantity);
  const isCompliant = boolean(item.isCompliant);
  if (missingQuantity !== Math.max(0, minQuantity - currentValidQuantity)
    || isCompliant !== (currentValidQuantity >= minQuantity)
    || (status === 'COMPLIANT') !== isCompliant
    || (status === 'MISSING' && totalQuantity >= minQuantity)
    || (status === 'NEEDS_RENEWAL_OR_REPAIR' && totalQuantity < minQuantity)) return malformed();

  return {
    categoryCode: text(item.categoryCode, true),
    name: text(item.name, true),
    minQuantity,
    totalQuantity,
    currentValidQuantity,
    expiringSoonQuantity: integer(item.expiringSoonQuantity),
    expiredQuantity: integer(item.expiredQuantity),
    damagedQuantity: integer(item.damagedQuantity),
    missingQuantity,
    isCompliant,
    status,
    items: array(item.items, parseEquipment),
  };
}

function parseInventorySummary(value: unknown): EquipmentInventorySummary {
  const item = record(value);
  return {
    totalRecords: integer(item.totalRecords),
    totalQuantity: integer(item.totalQuantity),
    validQuantity: integer(item.validQuantity),
    expiringSoonQuantity: integer(item.expiringSoonQuantity),
    expiredQuantity: integer(item.expiredQuantity),
    damagedQuantity: integer(item.damagedQuantity),
    expiringSoonRecords: integer(item.expiringSoonRecords),
    expiredRecords: integer(item.expiredRecords),
    damagedRecords: integer(item.damagedRecords),
  };
}

export function parseEquipmentComplianceResponse(
  value: unknown,
  facilityId: string,
  parseEquipment: EquipmentParser,
): EquipmentCompliance {
  const envelope = record(value);
  if (envelope.success === false) {
    const error = new Error('Equipment compliance request failed');
    error.name = 'EquipmentComplianceRequestError';
    throw error;
  }
  if (envelope.success !== true || typeof envelope.message !== 'string') return malformed();

  const data = record(envelope.data);
  const requiredItems = array(data.requiredItems, (item) => parseRequirement(item, parseEquipment));
  const status = data.overallStatus;
  if (status !== 'COMPLIANT' && status !== 'NON_COMPLIANT' && status !== 'NO_REQUIREMENTS') return malformed();
  const isCompliant = boolean(data.isCompliant);
  const totalRequiredCategories = integer(data.totalRequiredCategories);
  const compliantCategories = integer(data.compliantCategories);
  const totalRequiredQuantity = integer(data.totalRequiredQuantity);
  const totalValidRequiredQuantity = integer(data.totalValidRequiredQuantity);
  const totalMissingQuantity = integer(data.totalMissingQuantity);
  const complianceRate = integer(data.complianceRate);
  const requiredCodes = new Set(requiredItems.map((item) => item.categoryCode.trim().toUpperCase()));

  if (complianceRate > 100
    || totalRequiredCategories !== requiredItems.length
    || compliantCategories !== requiredItems.filter((item) => item.isCompliant).length
    || totalRequiredQuantity !== requiredItems.reduce((sum, item) => sum + item.minQuantity, 0)
    || totalValidRequiredQuantity !== requiredItems.reduce((sum, item) => sum + Math.min(item.currentValidQuantity, item.minQuantity), 0)
    || totalMissingQuantity !== requiredItems.reduce((sum, item) => sum + item.missingQuantity, 0)
    || (status === 'NO_REQUIREMENTS') !== (requiredItems.length === 0)
    || (status === 'NO_REQUIREMENTS' ? !isCompliant : isCompliant !== (compliantCategories === requiredItems.length))
    || (status !== 'NO_REQUIREMENTS' && status !== (isCompliant ? 'COMPLIANT' : 'NON_COMPLIANT'))) {
    return malformed();
  }

  const extraEquipments = array(data.extraEquipments, parseEquipment);
  if (extraEquipments.some((equipment) => requiredCodes.has(equipment.categoryCode.trim().toUpperCase()))) return malformed();

  return {
    facility: parseFacility(data.facility, facilityId),
    isCompliant,
    overallStatus: status as EquipmentComplianceStatus,
    complianceRate,
    totalRequiredCategories,
    compliantCategories,
    totalRequiredQuantity,
    totalValidRequiredQuantity,
    totalMissingQuantity,
    requiredItems,
    extraEquipments,
    inventorySummary: parseInventorySummary(data.inventorySummary),
  };
}
