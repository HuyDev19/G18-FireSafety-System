export const DEFAULT_EXPIRING_THRESHOLD_DAYS = 30;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export enum EquipmentCondition {
  GOOD = 'GOOD',
  NEEDS_REPAIR = 'NEEDS_REPAIR',
  NEEDS_MAINTENANCE = 'NEEDS_MAINTENANCE',
  BROKEN = 'BROKEN',
  EXPIRED = 'EXPIRED',
}

export const EQUIPMENT_CATEGORY_LABELS: Readonly<Record<string, string>> = {
  EXTINGUISHER: 'Bình chữa cháy',
  SMOKE_DETECTOR: 'Đầu báo khói',
  HEAT_DETECTOR: 'Đầu báo nhiệt',
  EXIT_LIGHT: 'Đèn thoát nạn',
  EMERGENCY_LIGHT: 'Đèn chiếu sáng sự cố',
  FIRE_PUMP: 'Máy bơm chữa cháy',
  FIRE_HOSE: 'Họng nước vách tường',
  SPRINKLER: 'Hệ thống Sprinkler tự động',
  SAND_BUCKET: 'Bể cát chữa cháy',
  FOAM_SYSTEM: 'Hệ thống chữa cháy bọt',
  FIRE_ALARM_PANEL: 'Tủ trung tâm báo cháy',
  FIRE_ALARM_BUTTON: 'Nút ấn báo cháy khẩn cấp',
  OTHER: 'Thiết bị PCCC khác',
};

export function getEquipmentCategoryLabel(categoryCode?: string | null): string {
  const normalized = categoryCode?.trim().toUpperCase();
  if (!normalized) {
    return EQUIPMENT_CATEGORY_LABELS.OTHER;
  }
  return EQUIPMENT_CATEGORY_LABELS[normalized] ?? EQUIPMENT_CATEGORY_LABELS.OTHER;
}

export type ExpiryStatus = 'VALID' | 'EXPIRING_SOON' | 'EXPIRED';

export interface RequiredEquipmentRule {
  code: string;
  name?: string;
  minQuantity?: number;
}

export interface EquipmentExpiryClassification {
  expiryStatus: ExpiryStatus;
  daysUntilExpiry: number;
  isExpired: boolean;
  isExpiringSoon: boolean;
  isOperational: boolean;
}

export interface EquipmentComparableRecord {
  id: string;
  categoryCode: string;
  name: string;
  quantity: number;
  locationNote: string;
  expiresAt: Date | string;
  condition: string;
}

/**
 * Đánh dấu tự động trạng thái hạn kiểm định thiết bị (Sắp hết hạn <= 30 ngày, Đã hết hạn, Còn hạn).
 */
export function classifyEquipmentExpiry(
  equipment: { expiresAt: Date | string; condition: string },
  now: Date = new Date(),
  thresholdDays: number = DEFAULT_EXPIRING_THRESHOLD_DAYS,
): EquipmentExpiryClassification {
  const expiresAtDate =
    equipment.expiresAt instanceof Date ? equipment.expiresAt : new Date(equipment.expiresAt);
  const diffMs = expiresAtDate.getTime() - now.getTime();
  const isPastDue = diffMs <= 0;
  const isExpired = isPastDue || equipment.condition === EquipmentCondition.EXPIRED;

  const daysUntilExpiry = isPastDue
    ? Math.floor(diffMs / MS_PER_DAY)
    : Math.ceil(diffMs / MS_PER_DAY);

  const isExpiringSoon = !isExpired && diffMs <= thresholdDays * MS_PER_DAY;
  const expiryStatus: ExpiryStatus = isExpired
    ? 'EXPIRED'
    : isExpiringSoon
      ? 'EXPIRING_SOON'
      : 'VALID';

  const isOperational = equipment.condition === EquipmentCondition.GOOD && !isPastDue;

  return {
    expiryStatus,
    daysUntilExpiry,
    isExpired,
    isExpiringSoon,
    isOperational,
  };
}

/**
 * Bổ sung các cờ phân loại hạn kiểm định vào bản ghi thiết bị trả ra API.
 */
export function enrichEquipmentRecord<T extends { expiresAt: Date | string; condition: string }>(
  equipment: T,
  now: Date = new Date(),
  thresholdDays: number = DEFAULT_EXPIRING_THRESHOLD_DAYS,
): T & EquipmentExpiryClassification {
  return {
    ...equipment,
    ...classifyEquipmentExpiry(equipment, now, thresholdDays),
  };
}

/**
 * Chuẩn hóa danh sách thiết bị bắt buộc tối thiểu từ JSON FacilityType.requiredEquipments.
 */
export function parseRequiredEquipmentRules(rawRules: unknown): RequiredEquipmentRule[] {
  if (!Array.isArray(rawRules)) {
    return [];
  }

  return rawRules
    .filter(
      (item): item is RequiredEquipmentRule =>
        Boolean(item && typeof item === 'object' && typeof (item as RequiredEquipmentRule).code === 'string'),
    )
    .map((item) => ({
      code: item.code.trim().toUpperCase(),
      name: typeof item.name === 'string' && item.name.trim() ? item.name.trim() : item.code.trim(),
      minQuantity: Math.max(1, Number(item.minQuantity ?? 1) || 1),
    }));
}

/**
 * Đối chiếu danh mục thiết bị hiện có của cơ sở với định mức bắt buộc theo loại hình cơ sở (FR-04).
 */
export function evaluateEquipmentCompliance<T extends EquipmentComparableRecord>(
  requiredEquipmentsJson: unknown,
  equipments: T[],
  now: Date = new Date(),
  thresholdDays: number = DEFAULT_EXPIRING_THRESHOLD_DAYS,
) {
  const rules = parseRequiredEquipmentRules(requiredEquipmentsJson);
  const enriched = equipments.map((eq) => enrichEquipmentRecord(eq, now, thresholdDays));

  const requiredCodes = new Set(rules.map((r) => r.code));

  let totalQuantity = 0;
  let validQuantity = 0;
  let expiringSoonQuantity = 0;
  let expiredQuantity = 0;
  let damagedQuantity = 0;

  let expiringSoonRecords = 0;
  let expiredRecords = 0;
  let damagedRecords = 0;

  for (const eq of enriched) {
    totalQuantity += eq.quantity;
    if (eq.isOperational) {
      validQuantity += eq.quantity;
    }
    if (eq.isExpiringSoon) {
      expiringSoonQuantity += eq.quantity;
      expiringSoonRecords += 1;
    }
    if (eq.isExpired) {
      expiredQuantity += eq.quantity;
      expiredRecords += 1;
    } else if (eq.condition !== EquipmentCondition.GOOD) {
      damagedQuantity += eq.quantity;
      damagedRecords += 1;
    }
  }

  const requiredItems = rules.map((rule) => {
    const minQuantity = rule.minQuantity ?? 1;
    const matched = enriched.filter(
      (eq) => eq.categoryCode.trim().toUpperCase() === rule.code,
    );

    let installedQty = 0;
    let validQty = 0;
    let itemExpiringSoonQty = 0;
    let itemExpiredQty = 0;
    let itemDamagedQty = 0;

    for (const eq of matched) {
      installedQty += eq.quantity;
      if (eq.isOperational) {
        validQty += eq.quantity;
      }
      if (eq.isExpiringSoon) {
        itemExpiringSoonQty += eq.quantity;
      }
      if (eq.isExpired) {
        itemExpiredQty += eq.quantity;
      } else if (eq.condition !== EquipmentCondition.GOOD) {
        itemDamagedQty += eq.quantity;
      }
    }

    const missingQuantity = Math.max(0, minQuantity - validQty);
    const isCompliant = validQty >= minQuantity;
    const status = isCompliant
      ? 'COMPLIANT'
      : installedQty >= minQuantity
        ? 'NEEDS_RENEWAL_OR_REPAIR'
        : 'MISSING';

    return {
      categoryCode: rule.code,
      name: rule.name ?? rule.code,
      minQuantity,
      totalQuantity: installedQty,
      validQuantity: validQty,
      expiringSoonQuantity: itemExpiringSoonQty,
      expiredQuantity: itemExpiredQty,
      damagedQuantity: itemDamagedQty,
      missingQuantity,
      isCompliant,
      status,
      items: matched,
    };
  });

  const extraEquipments = enriched.filter(
    (eq) => !requiredCodes.has(eq.categoryCode.trim().toUpperCase()),
  );

  const totalRequiredCategories = requiredItems.length;
  const compliantCategories = requiredItems.filter((item) => item.isCompliant).length;
  const totalRequiredQuantity = requiredItems.reduce((sum, item) => sum + item.minQuantity, 0);
  const totalValidRequiredQuantity = requiredItems.reduce(
    (sum, item) => sum + Math.min(item.minQuantity, item.validQuantity),
    0,
  );
  const totalMissingQuantity = requiredItems.reduce((sum, item) => sum + item.missingQuantity, 0);
  const complianceRate =
    totalRequiredQuantity > 0
      ? Math.round((totalValidRequiredQuantity / totalRequiredQuantity) * 100)
      : 100;
  const isCompliant =
    totalRequiredCategories === 0 || compliantCategories === totalRequiredCategories;
  const overallStatus =
    totalRequiredCategories === 0
      ? 'NO_REQUIREMENTS'
      : isCompliant
        ? 'COMPLIANT'
        : 'NON_COMPLIANT';

  return {
    isCompliant,
    overallStatus,
    complianceRate,
    totalRequiredCategories,
    compliantCategories,
    totalRequiredQuantity,
    totalValidRequiredQuantity,
    totalMissingQuantity,
    requiredItems,
    extraEquipments,
    inventorySummary: {
      totalRecords: enriched.length,
      totalQuantity,
      validQuantity,
      expiringSoonQuantity,
      expiredQuantity,
      damagedQuantity,
      expiringSoonRecords,
      expiredRecords,
      damagedRecords,
    },
  };
}
