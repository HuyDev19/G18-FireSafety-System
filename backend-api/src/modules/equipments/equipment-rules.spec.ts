import {
  classifyEquipmentExpiry,
  EquipmentCondition,
  evaluateEquipmentCompliance,
  getEquipmentCategoryLabel,
} from './equipment-rules';

describe('EquipmentRules (FR-04 Expiry & Compliance Engine)', () => {
  const now = new Date('2026-12-08T00:00:00.000Z');
  const dayMs = 24 * 60 * 60 * 1000;

  describe('classifyEquipmentExpiry', () => {
    it('should mark VALID when expiresAt is more than 30 days away and condition is GOOD', () => {
      const result = classifyEquipmentExpiry(
        { expiresAt: new Date(now.getTime() + 31 * dayMs), condition: EquipmentCondition.GOOD },
        now,
      );

      expect(result.expiryStatus).toBe('VALID');
      expect(result.isExpiringSoon).toBe(false);
      expect(result.isExpired).toBe(false);
      expect(result.isOperational).toBe(true);
      expect(result.daysUntilExpiry).toBe(31);
    });

    it('should mark EXPIRING_SOON at exact 30-day boundary and within 30 days', () => {
      const boundary = classifyEquipmentExpiry(
        { expiresAt: new Date(now.getTime() + 30 * dayMs), condition: EquipmentCondition.GOOD },
        now,
      );
      expect(boundary.expiryStatus).toBe('EXPIRING_SOON');
      expect(boundary.isExpiringSoon).toBe(true);
      expect(boundary.isExpired).toBe(false);
      expect(boundary.isOperational).toBe(true);
      expect(boundary.daysUntilExpiry).toBe(30);

      const sameDayHours = classifyEquipmentExpiry(
        { expiresAt: new Date(now.getTime() + 6 * 60 * 60 * 1000), condition: EquipmentCondition.GOOD },
        now,
      );
      expect(sameDayHours.expiryStatus).toBe('EXPIRING_SOON');
      expect(sameDayHours.daysUntilExpiry).toBe(1);
    });

    it('should mark EXPIRED when expiresAt <= now or condition is EXPIRED', () => {
      const pastDue = classifyEquipmentExpiry(
        { expiresAt: new Date(now.getTime() - 2 * dayMs), condition: EquipmentCondition.GOOD },
        now,
      );
      expect(pastDue.expiryStatus).toBe('EXPIRED');
      expect(pastDue.isExpired).toBe(true);
      expect(pastDue.isExpiringSoon).toBe(false);
      expect(pastDue.isOperational).toBe(false);
      expect(pastDue.daysUntilExpiry).toBe(-2);

      const conditionExpired = classifyEquipmentExpiry(
        { expiresAt: new Date(now.getTime() + 60 * dayMs), condition: EquipmentCondition.EXPIRED },
        now,
      );
      expect(conditionExpired.expiryStatus).toBe('EXPIRED');
      expect(conditionExpired.isExpired).toBe(true);
      expect(conditionExpired.isOperational).toBe(false);
    });

    it('should mark BROKEN equipment as non-operational even if date is valid', () => {
      const broken = classifyEquipmentExpiry(
        { expiresAt: new Date(now.getTime() + 90 * dayMs), condition: EquipmentCondition.BROKEN },
        now,
      );
      expect(broken.expiryStatus).toBe('VALID');
      expect(broken.isOperational).toBe(false);
    });
  });

  describe('getEquipmentCategoryLabel', () => {
    it('maps equipment category codes to readable Vietnamese labels', () => {
      expect(getEquipmentCategoryLabel('EXTINGUISHER')).toBe('Bình chữa cháy');
      expect(getEquipmentCategoryLabel('fire_pump')).toBe('Máy bơm chữa cháy');
      expect(getEquipmentCategoryLabel('FIRE_HOSE')).toBe('Họng nước vách tường');
      expect(getEquipmentCategoryLabel('SMOKE_DETECTOR')).toBe('Đầu báo khói');
      expect(getEquipmentCategoryLabel('UNKNOWN_CODE')).toBe('Thiết bị PCCC khác');
    });
  });

  describe('evaluateEquipmentCompliance', () => {
    const karaokeRules = [
      { code: 'EXTINGUISHER', name: 'Bình chữa cháy xách tay', minQuantity: 4 },
      { code: 'SMOKE_DETECTOR', name: 'Đầu báo khói tự động', minQuantity: 6 },
      { code: 'EXIT_LIGHT', name: 'Đèn chỉ dẫn thoát nạn Exit', minQuantity: 2 },
    ];

    it('should return COMPLIANT (100%) when all required quantities are GOOD and unexpired', () => {
      const result = evaluateEquipmentCompliance(
        karaokeRules,
        [
          {
            id: 'eq-1',
            categoryCode: 'extinguisher',
            name: 'Bình MFZ4',
            quantity: 6,
            locationNote: 'Tầng 1',
            expiresAt: new Date(now.getTime() + 20 * dayMs), // EXPIRING_SOON nhưng vẫn đang hoạt động tốt
            condition: EquipmentCondition.GOOD,
          },
          {
            id: 'eq-2',
            categoryCode: 'SMOKE_DETECTOR',
            name: 'Đầu báo khói',
            quantity: 6,
            locationNote: 'Trần',
            expiresAt: new Date(now.getTime() + 120 * dayMs),
            condition: EquipmentCondition.GOOD,
          },
          {
            id: 'eq-3',
            categoryCode: 'EXIT_LIGHT',
            name: 'Đèn Exit',
            quantity: 2,
            locationNote: 'Cầu thang',
            expiresAt: new Date(now.getTime() + 180 * dayMs),
            condition: EquipmentCondition.GOOD,
          },
          {
            id: 'eq-extra',
            categoryCode: 'SAND_BUCKET',
            name: 'Thùng cát',
            quantity: 1,
            locationNote: 'Sân',
            expiresAt: new Date(now.getTime() + 180 * dayMs),
            condition: EquipmentCondition.GOOD,
          },
        ],
        now,
      );

      expect(result.isCompliant).toBe(true);
      expect(result.overallStatus).toBe('COMPLIANT');
      expect(result.complianceRate).toBe(100);
      expect(result.totalMissingQuantity).toBe(0);
      expect(result.extraEquipments).toHaveLength(1);
      expect(result.inventorySummary.expiringSoonRecords).toBe(1);
      expect(result.inventorySummary.expiringSoonQuantity).toBe(6);
    });

    it('should detect NEEDS_RENEWAL_OR_REPAIR vs MISSING without letting surplus mask shortages', () => {
      const result = evaluateEquipmentCompliance(
        karaokeRules,
        [
          {
            id: 'eq-1',
            categoryCode: 'EXTINGUISHER',
            name: 'Bình MFZ4 quá hạn',
            quantity: 4,
            locationNote: 'Tầng 1',
            expiresAt: new Date(now.getTime() - 5 * dayMs),
            condition: EquipmentCondition.GOOD,
          },
          {
            id: 'eq-2',
            categoryCode: 'SMOKE_DETECTOR',
            name: 'Đầu báo khói dư nhiều',
            quantity: 20, // dư 14 cái nhưng không bù cho bình chữa cháy & đèn Exit được
            locationNote: 'Trần',
            expiresAt: new Date(now.getTime() + 100 * dayMs),
            condition: EquipmentCondition.GOOD,
          },
        ],
        now,
      );

      expect(result.isCompliant).toBe(false);
      expect(result.overallStatus).toBe('NON_COMPLIANT');
      expect(result.compliantCategories).toBe(1);
      expect(result.totalRequiredQuantity).toBe(12); // 4 + 6 + 2
      expect(result.totalValidRequiredQuantity).toBe(6); // min(6, 20) = 6
      expect(result.complianceRate).toBe(50);
      expect(result.totalMissingQuantity).toBe(6); // 4 extinguishers + 2 exit lights

      const extinguisherCheck = result.requiredItems.find((i) => i.categoryCode === 'EXTINGUISHER');
      const exitCheck = result.requiredItems.find((i) => i.categoryCode === 'EXIT_LIGHT');
      expect(extinguisherCheck?.status).toBe('NEEDS_RENEWAL_OR_REPAIR');
      expect(extinguisherCheck?.expiredQuantity).toBe(4);
      expect(exitCheck?.status).toBe('MISSING');
    });

    it('should handle facility types without requiredEquipments gracefully', () => {
      const result = evaluateEquipmentCompliance(null, [], now);
      expect(result.isCompliant).toBe(true);
      expect(result.overallStatus).toBe('NO_REQUIREMENTS');
      expect(result.complianceRate).toBe(100);
    });
  });
});
