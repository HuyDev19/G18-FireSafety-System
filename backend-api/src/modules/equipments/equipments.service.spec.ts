import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { RiskLevelCode, RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RiskService } from '../facilities/risk.service';
import { EquipmentCondition } from './equipment-rules';
import { EquipmentsService } from './equipments.service';

describe('EquipmentsService (FR-04 CRUD, Expiry Filtering, Compliance & IDOR)', () => {
  let service: EquipmentsService;

  const now = new Date('2026-12-08T00:00:00.000Z');
  const dayMs = 24 * 60 * 60 * 1000;

  const mockPrisma = {
    facility: {
      findFirst: jest.fn(),
    },
    equipment: {
      count: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  const mockRiskService = {
    recalculateFacilityRisk: jest.fn(),
  };

  const mockAuditService = {
    createLog: jest.fn(),
  };

  const adminUser: AuthenticatedUser = {
    id: 'admin-1',
    email: 'admin@pccc.gov.vn',
    role: RoleCode.ADMIN,
    fullName: 'Quản trị viên',
  };

  const leaderUser: AuthenticatedUser = {
    id: 'leader-1',
    email: 'lanhdao@pccc.gov.vn',
    role: RoleCode.LEADER,
    areaCode: 'ALL',
    fullName: 'Lãnh đạo',
  };

  const inspectorQ1: AuthenticatedUser = {
    id: 'inspector-q1',
    email: 'cb.q1@pccc.gov.vn',
    role: RoleCode.INSPECTOR,
    areaCode: 'Quận 1, Quận 3',
    fullName: 'Cán bộ Q1',
  };

  const ownerUser: AuthenticatedUser = {
    id: 'owner-1',
    email: 'owner1@example.com',
    role: RoleCode.OWNER,
    fullName: 'Chủ cơ sở 1',
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EquipmentsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: RiskService, useValue: mockRiskService },
        { provide: AuditService, useValue: mockAuditService },
      ],
    }).compile();

    service = module.get<EquipmentsService>(EquipmentsService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('findAll & findByFacility (Scope & ?expiringWithinDays=30)', () => {
    it('should restrict OWNER to their own facilities and filter expiringWithinDays=30', async () => {
      mockPrisma.equipment.count.mockResolvedValue(1);
      mockPrisma.equipment.findMany.mockResolvedValue([
        {
          id: 'eq-1',
          facilityId: 'fac-1',
          categoryCode: 'EXTINGUISHER',
          name: 'Bình chữa cháy bột MFZ4',
          quantity: 4,
          locationNote: 'Tầng 1',
          expiresAt: new Date(now.getTime() + 15 * dayMs),
          condition: EquipmentCondition.GOOD,
          facility: {
            id: 'fac-1',
            code: 'CS-HCM-0001',
            name: 'Cơ sở của tôi',
            district: 'Quận 1',
            ward: 'Bến Nghé',
            riskLevel: RiskLevelCode.MEDIUM,
          },
        },
      ]);

      const result = await service.findAll(
        ownerUser,
        { page: 1, limit: 20, expiringWithinDays: 30 },
        now,
      );

      expect(result.meta.total).toBe(1);
      expect(result.data[0].expiryStatus).toBe('EXPIRING_SOON');
      expect(result.data[0].isExpiringSoon).toBe(true);
      expect(result.data[0].daysUntilExpiry).toBe(15);

      const expectedCutoff = new Date(now.getTime() + 30 * dayMs);
      expect(mockPrisma.equipment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            AND: expect.arrayContaining([
              {
                facility: {
                  AND: [{ deletedAt: null }, { ownerUserId: 'owner-1' }],
                },
              },
              {
                OR: [
                  { expiresAt: { lte: expectedCutoff } },
                  { condition: EquipmentCondition.EXPIRED },
                ],
              },
            ]),
          },
        }),
      );
    });

    it('should exclude expired equipment when includeExpired is false with expiringWithinDays', async () => {
      mockPrisma.facility.findFirst.mockResolvedValue({
        id: 'fac-q1',
        district: 'Quận 1',
        ownerUserId: 'owner-1',
        assignedInspectorId: 'inspector-q1',
      });
      mockPrisma.equipment.count.mockResolvedValue(0);
      mockPrisma.equipment.findMany.mockResolvedValue([]);

      await service.findByFacility(
        inspectorQ1,
        'fac-q1',
        { expiringWithinDays: 30, includeExpired: false },
        now,
      );

      const expectedCutoff = new Date(now.getTime() + 30 * dayMs);
      expect(mockPrisma.equipment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            AND: expect.arrayContaining([
              { facilityId: 'fac-q1' },
              {
                expiresAt: { gt: now, lte: expectedCutoff },
                condition: { not: EquipmentCondition.EXPIRED },
              },
            ]),
          },
        }),
      );
    });

    it('should reject OWNER and out-of-area INSPECTOR reading another facility equipments (Anti-IDOR)', async () => {
      mockPrisma.facility.findFirst.mockResolvedValue({
        id: 'fac-q10',
        district: 'Quận 10',
        ownerUserId: 'other-owner',
        assignedInspectorId: 'other-inspector',
      });

      await expect(service.findByFacility(ownerUser, 'fac-q10', {}, now)).rejects.toThrow(
        ForbiddenException,
      );
      await expect(service.findByFacility(inspectorQ1, 'fac-q10', {}, now)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should reject scoped LEADER (Quận 1) accessing facility equipments in Bình Tân (403 IDOR)', async () => {
      const scopedLeaderQ1: AuthenticatedUser = {
        id: 'leader-q1',
        email: 'leader.q1@pccc.gov.vn',
        role: RoleCode.LEADER,
        areaCode: 'Quận 1',
        fullName: 'Lãnh đạo Q1',
      };

      mockPrisma.facility.findFirst.mockResolvedValue({
        id: 'fac-bt',
        district: 'Quận Bình Tân',
        ownerUserId: 'owner-bt',
        assignedInspectorId: 'inspector-bt',
        facilityType: { id: 'ft-1', code: 'WAREHOUSE', name: 'Kho', requiredEquipments: [] },
        equipments: [],
      });

      await expect(service.findByFacility(scopedLeaderQ1, 'fac-bt', {}, now)).rejects.toThrow(
        ForbiddenException,
      );
      await expect(
        service.getComplianceByFacility(scopedLeaderQ1, 'fac-bt', now),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('getComplianceByFacility', () => {
    it('should evaluate compliance against FacilityType.requiredEquipments', async () => {
      mockPrisma.facility.findFirst.mockResolvedValue({
        id: 'fac-1',
        code: 'CS-HCM-0001',
        name: 'Karaoke Star',
        district: 'Quận 1',
        riskScore: 45,
        riskLevel: RiskLevelCode.MEDIUM,
        ownerUserId: 'owner-1',
        assignedInspectorId: 'inspector-q1',
        facilityType: {
          id: 'ft-karaoke',
          code: 'KARAOKE',
          name: 'Cơ sở Karaoke',
          inspectionIntervalDays: 90,
          requiredEquipments: [
            { code: 'EXTINGUISHER', name: 'Bình chữa cháy xách tay', minQuantity: 4 },
            { code: 'EXIT_LIGHT', name: 'Đèn Exit', minQuantity: 2 },
          ],
        },
        equipments: [
          {
            id: 'eq-1',
            categoryCode: 'EXTINGUISHER',
            name: 'Bình MFZ4',
            quantity: 4,
            locationNote: 'Hành lang',
            expiresAt: new Date(now.getTime() + 100 * dayMs),
            condition: EquipmentCondition.GOOD,
          },
        ],
      });

      const res = await service.getComplianceByFacility(inspectorQ1, 'fac-1', now);

      expect(res.facility.code).toBe('CS-HCM-0001');
      expect(res.isCompliant).toBe(false);
      expect(res.overallStatus).toBe('NON_COMPLIANT');
      expect(res.totalMissingQuantity).toBe(2);
      expect(res.requiredItems).toHaveLength(2);
    });

    it('should throw NotFoundException if facility does not exist', async () => {
      mockPrisma.facility.findFirst.mockResolvedValue(null);
      await expect(service.getComplianceByFacility(adminUser, 'missing', now)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('findById', () => {
    it('should throw ForbiddenException when INSPECTOR accesses equipment of out-of-area facility', async () => {
      mockPrisma.equipment.findFirst.mockResolvedValue({
        id: 'eq-q10',
        facilityId: 'fac-q10',
        expiresAt: new Date(now.getTime() + 60 * dayMs),
        condition: EquipmentCondition.GOOD,
        facility: {
          id: 'fac-q10',
          code: 'CS-Q10',
          name: 'Kho Q10',
          district: 'Quận 10',
          ward: 'Phường 12',
          riskLevel: RiskLevelCode.HIGH,
          ownerUserId: 'other-owner',
          assignedInspectorId: 'other-inspector',
        },
      });

      await expect(service.findById(inspectorQ1, 'eq-q10', now)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('create, update, remove', () => {
    it('should forbid LEADER and OWNER from creating, updating, or deleting equipment', async () => {
      await expect(
        service.create(leaderUser, {
          facilityId: 'fac-1',
          categoryCode: 'EXTINGUISHER',
          name: 'Bình bột',
          locationNote: 'Tầng 1',
          expiresAt: '2027-01-01T00:00:00.000Z',
        }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.update(ownerUser, 'eq-1', { quantity: 5 }),
      ).rejects.toThrow(ForbiddenException);

      await expect(service.remove(leaderUser, 'eq-1')).rejects.toThrow(ForbiddenException);
    });

    it('should reject duplicate qrCode on create with ConflictException', async () => {
      mockPrisma.facility.findFirst.mockResolvedValue({
        id: 'fac-1',
        district: 'Quận 1',
        ownerUserId: null,
        assignedInspectorId: 'inspector-q1',
      });
      mockPrisma.equipment.findUnique.mockResolvedValue({ id: 'eq-existing', qrCode: 'QR-01' });

      await expect(
        service.create(inspectorQ1, {
          facilityId: 'fac-1',
          categoryCode: 'EXTINGUISHER',
          name: 'Bình bột',
          locationNote: 'Tầng 1',
          expiresAt: '2027-01-01T00:00:00.000Z',
          qrCode: 'QR-01',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('should create equipment, trigger RiskService recalculation, and log AuditLog', async () => {
      mockPrisma.facility.findFirst.mockResolvedValue({
        id: 'fac-1',
        code: 'CS-HCM-0001',
        name: 'Karaoke Star',
        district: 'Quận 1',
        ownerUserId: null,
        assignedInspectorId: 'inspector-q1',
      });
      mockPrisma.equipment.findUnique.mockResolvedValue(null);

      const savedEquipment = {
        id: 'eq-new',
        facilityId: 'fac-1',
        categoryCode: 'EXTINGUISHER',
        name: 'Bình chữa cháy MFZ4',
        quantity: 6,
        locationNote: 'Tầng 1',
        expiresAt: new Date(now.getTime() + 180 * dayMs),
        condition: EquipmentCondition.GOOD,
        qrCode: 'QR-NEW-01',
      };

      mockPrisma.$transaction.mockImplementation(async (callback: any) => {
        return callback({
          equipment: { create: jest.fn().mockResolvedValue(savedEquipment) },
        });
      });

      mockRiskService.recalculateFacilityRisk.mockResolvedValue({
        score: 40,
        riskLevel: RiskLevelCode.MEDIUM,
        breakdown: { typeScore: 20, scaleScore: 15, equipmentScore: 5, historyScore: 0 },
        appliedScore: 40,
        appliedRiskLevel: RiskLevelCode.MEDIUM,
        overriddenPreserved: false,
      });

      const created = await service.create(
        inspectorQ1,
        {
          facilityId: 'fac-1',
          categoryCode: 'extinguisher',
          name: 'Bình chữa cháy MFZ4',
          quantity: 6,
          locationNote: 'Tầng 1',
          expiresAt: new Date(now.getTime() + 180 * dayMs).toISOString(),
          qrCode: 'QR-NEW-01',
        },
        '127.0.0.1',
        now,
      );

      expect(created.id).toBe('eq-new');
      expect(created.expiryStatus).toBe('VALID');
      expect(created.facilityRiskUpdate).toEqual({
        riskScore: 40,
        riskLevel: RiskLevelCode.MEDIUM,
        overriddenPreserved: false,
      });
      expect(mockRiskService.recalculateFacilityRisk).toHaveBeenCalledWith(
        'fac-1',
        expect.objectContaining({
          triggerEvent: 'EQUIPMENT_STATUS_CHANGED',
          reason: 'Thêm thiết bị PCCC: Bình chữa cháy MFZ4 (Bình chữa cháy)',
        }),
      );
      expect(mockAuditService.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'CREATE_EQUIPMENT',
          entity: 'EQUIPMENT',
          entityId: 'eq-new',
          ipAddress: '127.0.0.1',
        }),
      );
    });

    it('should recalculate risk when condition/quantity/expiresAt changes and skip when only locationNote changes', async () => {
      mockPrisma.equipment.findFirst.mockResolvedValue({
        id: 'eq-1',
        facilityId: 'fac-1',
        categoryCode: 'EXTINGUISHER',
        name: 'Bình MFZ4',
        quantity: 4,
        locationNote: 'Tầng 1',
        expiresAt: new Date(now.getTime() + 180 * dayMs),
        condition: EquipmentCondition.GOOD,
        qrCode: null,
        facility: {
          id: 'fac-1',
          district: 'Quận 1',
          ownerUserId: null,
          assignedInspectorId: 'inspector-q1',
        },
      });

      const txUpdate = jest.fn().mockResolvedValue({
        id: 'eq-1',
        facilityId: 'fac-1',
        categoryCode: 'EXTINGUISHER',
        name: 'Bình MFZ4',
        quantity: 4,
        locationNote: 'Tầng 2',
        expiresAt: new Date(now.getTime() + 180 * dayMs),
        condition: EquipmentCondition.GOOD,
      });

      mockPrisma.$transaction.mockImplementation(async (callback: any) => {
        return callback({ equipment: { update: txUpdate } });
      });

      await service.update(inspectorQ1, 'eq-1', { locationNote: 'Tầng 2' }, '127.0.0.1', now);
      expect(mockRiskService.recalculateFacilityRisk).not.toHaveBeenCalled();

      txUpdate.mockResolvedValueOnce({
        id: 'eq-1',
        facilityId: 'fac-1',
        categoryCode: 'EXTINGUISHER',
        name: 'Bình MFZ4',
        quantity: 4,
        locationNote: 'Tầng 1',
        expiresAt: new Date(now.getTime() + 180 * dayMs),
        condition: EquipmentCondition.BROKEN,
      });
      mockRiskService.recalculateFacilityRisk.mockResolvedValue({
        score: 55,
        riskLevel: RiskLevelCode.MEDIUM,
        breakdown: { typeScore: 20, scaleScore: 15, equipmentScore: 20, historyScore: 0 },
        appliedScore: 55,
        appliedRiskLevel: RiskLevelCode.MEDIUM,
        overriddenPreserved: false,
      });

      const updatedBroken = await service.update(
        inspectorQ1,
        'eq-1',
        { condition: EquipmentCondition.BROKEN },
        '127.0.0.1',
        now,
      );
      expect(mockRiskService.recalculateFacilityRisk).toHaveBeenCalledTimes(1);
      expect(mockRiskService.recalculateFacilityRisk).toHaveBeenCalledWith(
        'fac-1',
        expect.objectContaining({
          triggerEvent: 'EQUIPMENT_STATUS_CHANGED',
          reason: 'Cập nhật thiết bị PCCC: Bình MFZ4 (Bình chữa cháy)',
        }),
      );
      expect(updatedBroken.facilityRiskUpdate?.riskScore).toBe(55);
    });

    it('should delete equipment, recalculate facility risk, and log AuditLog', async () => {
      mockPrisma.equipment.findFirst.mockResolvedValue({
        id: 'eq-1',
        facilityId: 'fac-1',
        categoryCode: 'EXTINGUISHER',
        name: 'Bình MFZ4',
        quantity: 4,
        condition: EquipmentCondition.GOOD,
        facility: {
          id: 'fac-1',
          district: 'Quận 1',
          ownerUserId: null,
          assignedInspectorId: 'inspector-q1',
        },
      });

      const txDelete = jest.fn().mockResolvedValue({});
      mockPrisma.$transaction.mockImplementation(async (callback: any) => {
        return callback({ equipment: { delete: txDelete } });
      });

      mockRiskService.recalculateFacilityRisk.mockResolvedValue({
        score: 60,
        riskLevel: RiskLevelCode.MEDIUM,
        breakdown: { typeScore: 20, scaleScore: 15, equipmentScore: 25, historyScore: 0 },
        appliedScore: 60,
        appliedRiskLevel: RiskLevelCode.MEDIUM,
        overriddenPreserved: false,
      });

      const result = await service.remove(adminUser, 'eq-1', '127.0.0.1');

      expect(txDelete).toHaveBeenCalledWith({ where: { id: 'eq-1' } });
      expect(result.facilityRiskUpdate.riskScore).toBe(60);
      expect(mockRiskService.recalculateFacilityRisk).toHaveBeenCalledWith(
        'fac-1',
        expect.objectContaining({
          triggerEvent: 'EQUIPMENT_STATUS_CHANGED',
          reason: 'Xóa thiết bị PCCC: Bình MFZ4 (Bình chữa cháy)',
        }),
      );
      expect(mockAuditService.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'DELETE_EQUIPMENT',
          entity: 'EQUIPMENT',
          entityId: 'eq-1',
        }),
      );
    });
  });
});
