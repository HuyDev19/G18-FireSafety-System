import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { FacilityStatus, RiskLevelCode, RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { FacilitiesService } from './facilities.service';
import { RiskService } from './risk.service';

describe('FacilitiesService (FR-02 CRUD, Scope & Override Risk)', () => {
  let service: FacilitiesService;

  const mockPrisma = {
    facilityType: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
    },
    facility: {
      count: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    user: {
      findFirst: jest.fn(),
    },
    riskAssessment: {
      create: jest.fn(),
    },
    riskScoreHistory: {
      create: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  const mockRiskService = {
    calculateRiskLevel: jest.fn((score: number) => {
      if (score >= 65) return RiskLevelCode.HIGH;
      if (score >= 35) return RiskLevelCode.MEDIUM;
      return RiskLevelCode.LOW;
    }),
    recalculateFacilityRisk: jest.fn(),
  };

  const mockAuditService = {
    createLog: jest.fn(),
  };

  const adminUser: AuthenticatedUser = {
    id: 'admin-1',
    email: 'admin@pccc.gov.vn',
    role: RoleCode.ADMIN,
    fullName: 'Admin',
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
        FacilitiesService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: RiskService, useValue: mockRiskService },
        { provide: AuditService, useValue: mockAuditService },
      ],
    }).compile();

    service = module.get<FacilitiesService>(FacilitiesService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('findAll & getMapMarkers (Role Scope)', () => {
    it('should restrict OWNER to facilities with ownerUserId = currentUser.id', async () => {
      mockPrisma.facility.count.mockResolvedValue(1);
      mockPrisma.facility.findMany.mockResolvedValue([
        {
          id: 'fac-1',
          code: 'CS-HCM-0001',
          name: 'Cơ sở của tôi',
          facilityType: { id: 'ft-1', code: 'KARAOKE', name: 'Karaoke', baseRiskScore: 20 },
          _count: { equipments: 3, violations: 1, incidents: 0, documents: 2 },
        },
      ]);

      const result = await service.findAll(ownerUser, { page: 1, limit: 10 });

      expect(result.meta.total).toBe(1);
      expect(result.data[0].hasOpenViolation).toBe(true);
      expect(mockPrisma.facility.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            AND: expect.arrayContaining([
              { deletedAt: null },
              { ownerUserId: 'owner-1' },
            ]),
          },
        }),
      );
    });

    it('should apply areaCode and assignedInspectorId filter for INSPECTOR on map-markers', async () => {
      mockPrisma.facility.findMany.mockResolvedValue([
        {
          id: 'fac-1',
          code: 'CS-HCM-0001',
          name: 'KS Rex',
          district: 'Quận 1',
          ward: 'Sài Gòn',
          facilityTypeId: 'ft-1',
          latitude: 10.77,
          longitude: 106.7,
          riskScore: 40,
          riskLevel: RiskLevelCode.MEDIUM,
          status: FacilityStatus.ACTIVE,
          nextInspectionDue: null,
          _count: { violations: 0 },
        },
      ]);

      const markers = await service.getMapMarkers(inspectorQ1, {});
      expect(markers).toHaveLength(1);
      expect(markers[0].hasOpenViolation).toBe(false);
      expect(mockPrisma.facility.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            AND: expect.arrayContaining([
              { deletedAt: null },
              {
                OR: [
                  { assignedInspectorId: 'inspector-q1' },
                  { district: { in: ['Quận 1', 'Quận 3'] } },
                ],
              },
            ]),
          },
        }),
      );
    });
  });

  describe('findById (IDOR Prevention)', () => {
    it('should reject INSPECTOR reading facility outside their area (Quận 1 vs Quận 10)', async () => {
      mockPrisma.facility.findFirst.mockResolvedValue({
        id: 'fac-q10',
        district: 'Quận 10',
        ownerUserId: 'owner-10',
        assignedInspectorId: 'other-inspector',
        facilityType: { name: 'Kho' },
        _count: { equipments: 0, violations: 0, incidents: 0, documents: 0, schedules: 0 },
      });

      await expect(service.findById(inspectorQ1, 'fac-q10')).rejects.toThrow(ForbiddenException);
    });

    it('should reject scoped LEADER (Quận 1) accessing, updating, or overriding facility in Bình Tân (403 IDOR)', async () => {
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
        facilityType: { name: 'Kho' },
        _count: { equipments: 0, violations: 0, incidents: 0, documents: 0, schedules: 0 },
      });

      await expect(service.findById(scopedLeaderQ1, 'fac-bt')).rejects.toThrow(ForbiddenException);
      await expect(
        service.overrideRisk(scopedLeaderQ1, 'fac-bt', {
          riskLevel: RiskLevelCode.HIGH,
          reason: 'Kiểm tra vượt phạm vi',
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('create & update', () => {
    it('should reject INSPECTOR creating facility outside assigned areaCode', async () => {
      await expect(
        service.create(inspectorQ1, {
          name: 'Kho Quận 10',
          facilityTypeId: 'ft-1',
          address: '123 Sư Vạn Hạnh',
          ward: 'Phường 12',
          district: 'Quận 10',
          areaM2: 1200,
          floors: 2,
          ownerName: 'Nguyễn Văn A',
          ownerPhone: '0909000111',
          latitude: 10.77,
          longitude: 106.66,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should create facility with auto-generated code, initial risk score, and AuditLog', async () => {
      mockPrisma.facilityType.findUnique.mockResolvedValue({ id: 'ft-1', baseRiskScore: 22 });
      mockPrisma.facility.count.mockResolvedValue(40);
      mockPrisma.facility.findUnique.mockResolvedValue(null);

      const createdRecord = {
        id: 'fac-new',
        code: 'CS-HCM-0041',
        name: 'Nhà xưởng Bình Tân',
        district: 'Quận Bình Tân',
      };

      mockPrisma.$transaction.mockImplementation(async (callback: any) => {
        return callback({
          facility: { create: jest.fn().mockResolvedValue(createdRecord) },
        });
      });

      mockRiskService.recalculateFacilityRisk.mockResolvedValue({
        score: 37,
        riskLevel: RiskLevelCode.MEDIUM,
        breakdown: { typeScore: 22, scaleScore: 15, equipmentScore: 0, historyScore: 0 },
        appliedScore: 37,
        appliedRiskLevel: RiskLevelCode.MEDIUM,
        overriddenPreserved: false,
      });

      const result = await service.create(
        adminUser,
        {
          name: 'Nhà xưởng Bình Tân',
          facilityTypeId: 'ft-1',
          address: '298 Hồ Học Lãm',
          ward: 'Phường An Lạc',
          district: 'Quận Bình Tân',
          areaM2: 1200,
          floors: 2,
          ownerName: 'Lê Văn C',
          ownerPhone: '0909123456',
          latitude: 10.728,
          longitude: 106.612,
        },
        '127.0.0.1',
      );

      expect(result.code).toBe('CS-HCM-0041');
      expect(result.riskScore).toBe(37);
      expect(result.riskLevel).toBe(RiskLevelCode.MEDIUM);
      expect(mockRiskService.recalculateFacilityRisk).toHaveBeenCalledWith(
        'fac-new',
        expect.objectContaining({ triggerEvent: 'FACILITY_CREATED' }),
      );
      expect(mockAuditService.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'CREATE_FACILITY',
          entityId: 'fac-new',
          ipAddress: '127.0.0.1',
        }),
      );
    });

    it('should recalculate FR-03 risk when areaM2 changes on update', async () => {
      mockPrisma.facility.findFirst.mockResolvedValue({
        id: 'fac-1',
        name: 'Cơ sở Q1',
        facilityTypeId: 'ft-1',
        district: 'Quận 1',
        areaM2: 250,
        floors: 2,
        ownerUserId: 'owner-1',
        assignedInspectorId: 'inspector-q1',
        riskScore: 17,
        riskLevel: RiskLevelCode.LOW,
      });

      mockPrisma.$transaction.mockImplementation(async (callback: any) => {
        return callback({
          facility: {
            update: jest.fn().mockResolvedValue({
              id: 'fac-1',
              name: 'Cơ sở Q1',
              facilityTypeId: 'ft-1',
              district: 'Quận 1',
              areaM2: 5500,
              floors: 2,
            }),
          },
        });
      });

      mockRiskService.recalculateFacilityRisk.mockResolvedValue({
        score: 32,
        riskLevel: RiskLevelCode.LOW,
        breakdown: { typeScore: 12, scaleScore: 20, equipmentScore: 0, historyScore: 0 },
        appliedScore: 32,
        appliedRiskLevel: RiskLevelCode.LOW,
        overriddenPreserved: false,
      });

      const updated = await service.update(inspectorQ1, 'fac-1', { areaM2: 5500 }, '127.0.0.1');
      expect(updated.riskScore).toBe(32);
      expect(mockRiskService.recalculateFacilityRisk).toHaveBeenCalledWith(
        'fac-1',
        expect.objectContaining({ triggerEvent: 'FACILITY_UPDATED' }),
      );
    });
  });

  describe('remove (Soft Delete) & overrideRisk', () => {
    it('should reject non-ADMIN deleting facility and soft-delete for ADMIN', async () => {
      await expect(service.remove(inspectorQ1, 'fac-1')).rejects.toThrow(ForbiddenException);

      mockPrisma.facility.findFirst.mockResolvedValue({
        id: 'fac-1',
        code: 'CS-HCM-0001',
        name: 'KS Rex',
      });
      mockPrisma.facility.update.mockResolvedValue({});

      const res = await service.remove(adminUser, 'fac-1', '127.0.0.1');
      expect(res.deletedAt).toBeInstanceOf(Date);
      expect(mockPrisma.facility.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'fac-1' },
          data: { deletedAt: expect.any(Date) },
        }),
      );
      expect(mockAuditService.createLog).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'DELETE_FACILITY', entityId: 'fac-1' }),
      );
    });

    it('should allow LEADER to override risk manually with RiskAssessment, RiskScoreHistory, and AuditLog', async () => {
      const leaderUser: AuthenticatedUser = {
        id: 'leader-1',
        email: 'lanhdao@pccc.gov.vn',
        role: RoleCode.LEADER,
        areaCode: 'ALL',
        fullName: 'Lãnh đạo',
      };

      mockPrisma.facility.findFirst.mockResolvedValue({
        id: 'fac-1',
        district: 'Quận 1',
        ownerUserId: null,
        assignedInspectorId: null,
        riskScore: 40,
        riskLevel: RiskLevelCode.MEDIUM,
        riskOverridden: false,
      });

      const txRiskAssessmentCreate = jest.fn().mockResolvedValue({});
      const txHistoryCreate = jest.fn().mockResolvedValue({});
      mockPrisma.$transaction.mockImplementation(async (callback: any) => {
        return callback({
          facility: {
            update: jest.fn().mockResolvedValue({
              id: 'fac-1',
              riskScore: 80,
              riskLevel: RiskLevelCode.HIGH,
              riskOverridden: true,
            }),
          },
          riskAssessment: { create: txRiskAssessmentCreate },
          riskScoreHistory: { create: txHistoryCreate },
        });
      });

      const result = await service.overrideRisk(
        leaderUser,
        'fac-1',
        {
          riskLevel: RiskLevelCode.HIGH,
          riskScore: 80,
          reason: 'Bơm chữa cháy đang bảo trì khẩn cấp',
        },
        '10.0.0.5',
      );

      expect(result.riskOverridden).toBe(true);
      expect(result.riskLevel).toBe(RiskLevelCode.HIGH);
      expect(txRiskAssessmentCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ isManual: true, score: 80 }),
        }),
      );
      expect(txHistoryCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            triggerEvent: 'MANUAL_OVERRIDE',
            scoreBefore: 40,
            scoreAfter: 80,
          }),
        }),
      );
      expect(mockAuditService.createLog).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'OVERRIDE_RISK', entityId: 'fac-1' }),
      );
    });

    it('should throw NotFoundException if facility does not exist during overrideRisk', async () => {
      mockPrisma.facility.findFirst.mockResolvedValue(null);
      await expect(
        service.overrideRisk(adminUser, 'missing', {
          riskLevel: RiskLevelCode.HIGH,
          reason: 'Test',
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
