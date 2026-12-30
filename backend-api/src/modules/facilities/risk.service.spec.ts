import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { RiskLevelCode, RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { calculateRiskScoreAndLevel, RiskService } from './risk.service';

describe('RiskService (FR-03 Trigger & Trend Chart Engine)', () => {
  let service: RiskService;
  let prisma: PrismaService;
  let auditService: AuditService;

  const mockPrisma = {
    facility: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
    },
    inspection: {
      findUnique: jest.fn(),
    },
    violation: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    riskAssessment: {
      create: jest.fn(),
    },
    riskScoreHistory: {
      create: jest.fn(),
      findMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  const mockAudit = {
    createLog: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RiskService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: AuditService, useValue: mockAudit },
      ],
    }).compile();

    service = module.get<RiskService>(RiskService);
    prisma = module.get<PrismaService>(PrismaService);
    auditService = module.get<AuditService>(AuditService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('calculateRiskLevel', () => {
    it('should classify score boundaries correctly (0-34 LOW, 35-64 MEDIUM, 65-100 HIGH)', () => {
      expect(service.calculateRiskLevel(0)).toBe(RiskLevelCode.LOW);
      expect(service.calculateRiskLevel(34)).toBe(RiskLevelCode.LOW);
      expect(service.calculateRiskLevel(35)).toBe(RiskLevelCode.MEDIUM);
      expect(service.calculateRiskLevel(64)).toBe(RiskLevelCode.MEDIUM);
      expect(service.calculateRiskLevel(65)).toBe(RiskLevelCode.HIGH);
      expect(service.calculateRiskLevel(100)).toBe(RiskLevelCode.HIGH);
    });
  });

  describe('TRIGGER 1: onInspectionApproved (Đồng bộ 4 nhóm FR-03 khi Leader duyệt PC03)', () => {
    it('should recalculate 4-group risk score (e.g. 58 -> 66 HIGH), update lastInspectedAt, and log RiskScoreHistory', async () => {
      // Cơ sở ban đầu: type 20 + scale 20 + equipment 18 (thiếu 3/4) + history 0 = 58đ (MEDIUM)
      // Sau duyệt PC03 có thêm 1 MAJOR (+8đ) -> 20 + 20 + 18 + 8 = 66đ (HIGH)
      const futureDate = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);
      mockPrisma.facility.findFirst
        .mockResolvedValueOnce({
          id: 'fac-1',
          riskScore: 58,
          riskLevel: RiskLevelCode.MEDIUM,
        })
        .mockResolvedValueOnce({
          id: 'fac-1',
          areaM2: 1200,
          floors: 7, // scale = 20
          riskScore: 58,
          riskLevel: RiskLevelCode.MEDIUM,
          riskOverridden: false,
          facilityType: {
            baseRiskScore: 20,
            requiredEquipments: [{ code: 'EXTINGUISHER', minQuantity: 100 }],
          },
          equipments: [
            // 28 good out of 100 -> missing 72/100 -> round(0.72 * 25) = 18đ
            { categoryCode: 'EXTINGUISHER', quantity: 28, condition: 'GOOD', expiresAt: futureDate },
          ],
          violations: [{ id: 'vio-1', severity: 'MAJOR', status: 'OPEN' }], // +8đ
          incidents: [],
        });
      mockPrisma.inspection.findUnique.mockResolvedValue({
        id: 'insp-1',
        result: 'FAILED',
        status: 'APPROVED',
      });

      const txFacilityUpdate = jest.fn().mockResolvedValue({});
      const txRiskAssessmentCreate = jest.fn().mockResolvedValue({ id: 'ra-1' });
      const txHistoryCreate = jest.fn().mockResolvedValue({ id: 'hist-1' });

      mockPrisma.$transaction.mockImplementation(async (callback: any) => {
        return callback({
          facility: {
            findFirst: mockPrisma.facility.findFirst,
            update: txFacilityUpdate,
          },
          riskAssessment: { create: txRiskAssessmentCreate },
          riskScoreHistory: { create: txHistoryCreate },
        });
      });

      const result = await service.onInspectionApproved('fac-1', 'insp-1', 'leader-1');

      expect(result.scoreBefore).toBe(58);
      expect(result.scoreAfter).toBe(66);
      expect(result.riskLevel).toBe(RiskLevelCode.HIGH);
      expect(result.riskScoreHistoryId).toBe('hist-1');

      expect(txRiskAssessmentCreate).toHaveBeenCalledTimes(1);
      expect(txHistoryCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            facilityId: 'fac-1',
            inspectionId: 'insp-1',
            scoreBefore: 58,
            scoreAfter: 66,
            triggerEvent: 'INSPECTION_APPROVED',
            changeReason: 'Lãnh đạo duyệt Biên bản PC03: tính lại điểm rủi ro 4 nhóm FR-03',
          }),
        }),
      );
      expect(mockAudit.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'INSPECTION_APPROVED_RISK_UPDATE',
          entity: 'FACILITY',
          entityId: 'fac-1',
        }),
      );
    });
  });

  describe('TRIGGER 2: onViolationResolved (Đồng bộ 4 nhóm FR-03 khi nghiệm thu RESOLVED)', () => {
    it('should mark RESOLVED then recalculate 4-group risk (66 -> 58 MEDIUM) and log RiskScoreHistory', async () => {
      const futureDate = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);
      mockPrisma.facility.findFirst
        .mockResolvedValueOnce({
          id: 'fac-1',
          riskScore: 66,
          riskLevel: RiskLevelCode.HIGH,
        })
        .mockResolvedValueOnce({
          id: 'fac-1',
          areaM2: 1200,
          floors: 7, // 20đ
          riskScore: 66,
          riskLevel: RiskLevelCode.HIGH,
          riskOverridden: false,
          facilityType: {
            baseRiskScore: 20,
            requiredEquipments: [{ code: 'EXTINGUISHER', minQuantity: 100 }],
          },
          equipments: [
            { categoryCode: 'EXTINGUISHER', quantity: 28, condition: 'GOOD', expiresAt: futureDate }, // 18đ
          ],
          violations: [], // Sau khi RESOLVED, không còn vi phạm mở -> 0đ
          incidents: [],
        });
      mockPrisma.violation.findUnique.mockResolvedValue({
        id: 'vio-1',
        facilityId: 'fac-1',
        inspectionId: 'insp-1',
        severity: 'MAJOR',
        status: 'FIXING',
      });

      const txViolationUpdate = jest.fn().mockResolvedValue({});
      const txFacilityUpdate = jest.fn().mockResolvedValue({});
      const txRiskAssessmentCreate = jest.fn().mockResolvedValue({ id: 'ra-2' });
      const txHistoryCreate = jest.fn().mockResolvedValue({ id: 'hist-2' });

      mockPrisma.$transaction.mockImplementation(async (callback: any) => {
        return callback({
          violation: { update: txViolationUpdate },
          facility: {
            findFirst: mockPrisma.facility.findFirst,
            update: txFacilityUpdate,
          },
          riskAssessment: { create: txRiskAssessmentCreate },
          riskScoreHistory: { create: txHistoryCreate },
        });
      });

      const result = await service.onViolationResolved('fac-1', 'vio-1', 'inspector-1', {
        resolutionNote: 'Đã bổ sung bình chữa cháy đạt kiểm định',
      });

      expect(result.scoreBefore).toBe(66);
      expect(result.scoreAfter).toBe(58);
      expect(result.riskLevel).toBe(RiskLevelCode.MEDIUM);
      expect(result.riskScoreHistoryId).toBe('hist-2');
      expect(txViolationUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'vio-1' },
          data: expect.objectContaining({ status: 'RESOLVED' }),
        }),
      );
      expect(mockAudit.createLog).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'VIOLATION_RESOLVED_RISK_UPDATE',
          entity: 'VIOLATION',
          entityId: 'vio-1',
        }),
      );
    });
  });

  describe('getRiskScoreHistories (IDOR & Scope Enforcement)', () => {
    const facilityRecord = {
      id: 'fac-q1',
      district: 'Quận 1',
      ownerUserId: 'owner-1',
      assignedInspectorId: 'inspector-q1',
    };

    it('should throw NotFoundException when facility does not exist', async () => {
      mockPrisma.facility.findFirst.mockResolvedValue(null);

      const admin: AuthenticatedUser = {
        id: 'admin-1',
        email: 'admin@pccc.gov.vn',
        role: RoleCode.ADMIN,
        fullName: 'Admin',
      };

      await expect(service.getRiskScoreHistories('missing-fac', admin)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should reject OWNER accessing another owner facility risk history', async () => {
      mockPrisma.facility.findFirst.mockResolvedValue(facilityRecord);

      const otherOwner: AuthenticatedUser = {
        id: 'owner-2',
        email: 'other@example.com',
        role: RoleCode.OWNER,
        fullName: 'Other Owner',
      };

      await expect(service.getRiskScoreHistories('fac-q1', otherOwner)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should reject INSPECTOR accessing facility outside their area (Quận 1 vs Quận 10)', async () => {
      mockPrisma.facility.findFirst.mockResolvedValue({
        ...facilityRecord,
        district: 'Quận 10',
        assignedInspectorId: 'other-inspector',
      });

      const inspectorQ1: AuthenticatedUser = {
        id: 'inspector-q1',
        email: 'cb@pccc.gov.vn',
        role: RoleCode.INSPECTOR,
        areaCode: 'Quận 1',
        fullName: 'CB Q1',
      };

      await expect(service.getRiskScoreHistories('fac-q1', inspectorQ1)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should reject scoped LEADER (Quận 1) viewing risk history of facility in Bình Tân (403 IDOR)', async () => {
      mockPrisma.facility.findFirst.mockResolvedValue({
        ...facilityRecord,
        district: 'Quận Bình Tân',
      });

      const scopedLeaderQ1: AuthenticatedUser = {
        id: 'leader-q1',
        email: 'leader.q1@pccc.gov.vn',
        role: RoleCode.LEADER,
        areaCode: 'Quận 1',
        fullName: 'Lãnh đạo Q1',
      };

      await expect(service.getRiskScoreHistories('fac-q1', scopedLeaderQ1)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should return chronological risk history for authorized OWNER', async () => {
      mockPrisma.facility.findFirst.mockResolvedValue(facilityRecord);
      mockPrisma.riskScoreHistory.findMany.mockResolvedValue([
        { id: 'hist-1', scoreBefore: 40, scoreAfter: 70 },
      ]);

      const owner: AuthenticatedUser = {
        id: 'owner-1',
        email: 'owner1@example.com',
        role: RoleCode.OWNER,
        fullName: 'Owner 1',
      };

      const histories = await service.getRiskScoreHistories('fac-q1', owner);
      expect(histories).toHaveLength(1);
      expect(mockPrisma.riskScoreHistory.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { facilityId: 'fac-q1' },
          orderBy: { recordedAt: 'asc' },
        }),
      );
    });
  });

  describe('calculateRiskScoreAndLevel (4-Group FR-03 Formula & Boundaries)', () => {
    it('should enforce scale boundaries (299/300, 999/1000, 5000/5001 m2 and floors >= 7 priority)', () => {
      const base = {
        baseTypeScore: 10,
        requiredEquipCount: 0,
        missingOrExpiredEquipCount: 0,
        majorViolationCount12m: 0,
        minorViolationCount12m: 0,
        fireIncidentCount12m: 0,
      };

      expect(calculateRiskScoreAndLevel({ ...base, areaM2: 299, floors: 1 }).breakdown.scaleScore).toBe(5);
      expect(calculateRiskScoreAndLevel({ ...base, areaM2: 300, floors: 1 }).breakdown.scaleScore).toBe(10);
      expect(calculateRiskScoreAndLevel({ ...base, areaM2: 999, floors: 1 }).breakdown.scaleScore).toBe(10);
      expect(calculateRiskScoreAndLevel({ ...base, areaM2: 1000, floors: 1 }).breakdown.scaleScore).toBe(15);
      expect(calculateRiskScoreAndLevel({ ...base, areaM2: 5000, floors: 6 }).breakdown.scaleScore).toBe(15);
      expect(calculateRiskScoreAndLevel({ ...base, areaM2: 5001, floors: 1 }).breakdown.scaleScore).toBe(20);
      // floors >= 7 always gets 20 even when areaM2 < 5000
      expect(calculateRiskScoreAndLevel({ ...base, areaM2: 200, floors: 7 }).breakdown.scaleScore).toBe(20);
    });

    it('should avoid divide-by-zero when requiredEquipCount is 0 and cap group/total scores within bounds', () => {
      const zeroEquip = calculateRiskScoreAndLevel({
        baseTypeScore: -10,
        areaM2: 100,
        floors: 1,
        requiredEquipCount: 0,
        missingOrExpiredEquipCount: 5,
        majorViolationCount12m: -2,
        minorViolationCount12m: 0,
        fireIncidentCount12m: 0,
      });
      expect(zeroEquip.breakdown.typeScore).toBe(0);
      expect(zeroEquip.breakdown.equipmentScore).toBe(0);
      expect(zeroEquip.score).toBe(5);
      expect(zeroEquip.riskLevel).toBe(RiskLevelCode.LOW);

      const maxedOut = calculateRiskScoreAndLevel({
        baseTypeScore: 45, // clamped to 30
        areaM2: 10000,    // 20
        floors: 10,
        requiredEquipCount: 4,
        missingOrExpiredEquipCount: 10, // clamped to ratio 1 -> 25
        majorViolationCount12m: 5,      // 40 -> clamped to 25
        minorViolationCount12m: 5,
        fireIncidentCount12m: 3,
      });
      expect(maxedOut.breakdown).toEqual({
        typeScore: 30,
        scaleScore: 20,
        equipmentScore: 25,
        historyScore: 25,
      });
      expect(maxedOut.score).toBe(100);
      expect(maxedOut.riskLevel).toBe(RiskLevelCode.HIGH);
    });

    it('should classify threshold boundaries 34/35 and 64/65 accurately', () => {
      // type 19 + scale 15 = 34 -> LOW
      const s34 = calculateRiskScoreAndLevel({
        baseTypeScore: 19,
        areaM2: 1000,
        floors: 2,
        requiredEquipCount: 0,
        missingOrExpiredEquipCount: 0,
        majorViolationCount12m: 0,
        minorViolationCount12m: 0,
        fireIncidentCount12m: 0,
      });
      expect(s34.score).toBe(34);
      expect(s34.riskLevel).toBe(RiskLevelCode.LOW);

      // type 20 + scale 15 = 35 -> MEDIUM
      const s35 = calculateRiskScoreAndLevel({
        baseTypeScore: 20,
        areaM2: 1000,
        floors: 2,
        requiredEquipCount: 0,
        missingOrExpiredEquipCount: 0,
        majorViolationCount12m: 0,
        minorViolationCount12m: 0,
        fireIncidentCount12m: 0,
      });
      expect(s35.score).toBe(35);
      expect(s35.riskLevel).toBe(RiskLevelCode.MEDIUM);

      // type 30 + scale 20 + history 14 (1*8 + 2*3) = 64 -> MEDIUM
      const s64 = calculateRiskScoreAndLevel({
        baseTypeScore: 30,
        areaM2: 6000,
        floors: 2,
        requiredEquipCount: 0,
        missingOrExpiredEquipCount: 0,
        majorViolationCount12m: 1,
        minorViolationCount12m: 2,
        fireIncidentCount12m: 0,
      });
      expect(s64.score).toBe(64);
      expect(s64.riskLevel).toBe(RiskLevelCode.MEDIUM);

      // type 30 + scale 20 + history 15 (1*8 + 1*3 + ... wait: 5*3 = 15) = 65 -> HIGH
      const s65 = calculateRiskScoreAndLevel({
        baseTypeScore: 30,
        areaM2: 6000,
        floors: 2,
        requiredEquipCount: 0,
        missingOrExpiredEquipCount: 0,
        majorViolationCount12m: 0,
        minorViolationCount12m: 5,
        fireIncidentCount12m: 0,
      });
      expect(s65.score).toBe(65);
      expect(s65.riskLevel).toBe(RiskLevelCode.HIGH);
    });
  });

  describe('recalculateFacilityRisk', () => {
    it('should compute equipment deficit & open violations, update Facility and write RiskAssessment + RiskScoreHistory', async () => {
      const futureDate = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);
      const pastDate = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);

      mockPrisma.facility.findFirst.mockResolvedValue({
        id: 'fac-1',
        areaM2: 1200, // 15đ
        floors: 3,
        riskScore: 20,
        riskLevel: RiskLevelCode.LOW,
        riskOverridden: false,
        facilityType: {
          baseRiskScore: 20, // 20đ
          requiredEquipments: [
            { code: 'EXTINGUISHER', minQuantity: 4 },
            { code: 'EXIT_LIGHT', minQuantity: 2 },
          ],
        },
        equipments: [
          // 2 good extinguishers (missing 2), 2 expired exit lights (0 valid, missing 2) -> 4/6 missing = 17đ
          { categoryCode: 'EXTINGUISHER', quantity: 2, condition: 'GOOD', expiresAt: futureDate },
          { categoryCode: 'EXIT_LIGHT', quantity: 2, condition: 'GOOD', expiresAt: pastDate },
        ],
        violations: [
          { severity: 'MAJOR', status: 'OPEN' }, // +8đ
        ],
        incidents: [
          { incidentType: 'FIRE' }, // +10đ -> total history 18đ
        ],
      });
      mockPrisma.riskAssessment.create.mockResolvedValue({ id: 'ra-1' });
      mockPrisma.facility.update.mockResolvedValue({});
      mockPrisma.riskScoreHistory.create.mockResolvedValue({});

      const result = await service.recalculateFacilityRisk('fac-1', {
        performedByUserId: 'admin-1',
      });

      // 20 + 15 + Math.round((4/6)*25)=17 + 18 = 70 -> HIGH
      expect(result.score).toBe(70);
      expect(result.riskLevel).toBe(RiskLevelCode.HIGH);
      expect(result.overriddenPreserved).toBe(false);
      expect(mockPrisma.riskAssessment.create).toHaveBeenCalledTimes(1);
      expect(mockPrisma.facility.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'fac-1' },
          data: { riskScore: 70, riskLevel: RiskLevelCode.HIGH },
        }),
      );
      expect(mockPrisma.riskScoreHistory.create).toHaveBeenCalledTimes(1);
    });

    it('should preserve manual override when riskOverridden = true while still recording RiskAssessment', async () => {
      mockPrisma.facility.findFirst.mockResolvedValue({
        id: 'fac-ovr',
        areaM2: 200, // 5đ
        floors: 1,
        riskScore: 85,
        riskLevel: RiskLevelCode.HIGH,
        riskOverridden: true,
        facilityType: {
          baseRiskScore: 5, // 5đ
          requiredEquipments: [],
        },
        equipments: [],
        violations: [],
        incidents: [],
      });
      mockPrisma.riskAssessment.create.mockResolvedValue({ id: 'ra-ovr' });

      const result = await service.recalculateFacilityRisk('fac-ovr');

      expect(result.score).toBe(10);
      expect(result.appliedScore).toBe(85);
      expect(result.appliedRiskLevel).toBe(RiskLevelCode.HIGH);
      expect(result.overriddenPreserved).toBe(true);
      expect(mockPrisma.riskAssessment.create).toHaveBeenCalledTimes(1);
      expect(mockPrisma.facility.update).not.toHaveBeenCalled();
    });

    it('records scoreBefore equal to calculated score on FACILITY_CREATED (avoids 20 -> 67 jump)', async () => {
      mockPrisma.facility.findFirst.mockResolvedValue({
        id: 'fac-new',
        areaM2: 6000, // 20đ
        floors: 2,
        riskScore: 20, // giá trị mặc định schema
        riskLevel: RiskLevelCode.LOW,
        riskOverridden: false,
        facilityType: {
          baseRiskScore: 22, // 22đ
          requiredEquipments: [{ code: 'EXTINGUISHER', minQuantity: 4 }], // thiếu 4/4 -> 25đ
        },
        equipments: [],
        violations: [],
        incidents: [],
      });
      mockPrisma.riskAssessment.create.mockResolvedValue({ id: 'ra-new' });
      mockPrisma.facility.update.mockResolvedValue({});
      mockPrisma.riskScoreHistory.create.mockResolvedValue({ id: 'hist-new' });

      const result = await service.recalculateFacilityRisk('fac-new', {
        performedByUserId: 'admin-1',
        triggerEvent: 'FACILITY_CREATED',
        reason: 'Chấm điểm rủi ro ban đầu khi tạo mới cơ sở',
      });

      expect(result.score).toBe(67);
      expect(mockPrisma.riskScoreHistory.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            facilityId: 'fac-new',
            scoreBefore: 67,
            scoreAfter: 67,
            triggerEvent: 'FACILITY_CREATED',
          }),
        }),
      );
    });

    it('records initial FACILITY_CREATED history even when calculated score matches default 20', async () => {
      mockPrisma.facility.findFirst.mockResolvedValue({
        id: 'fac-default',
        areaM2: 200, // 5đ
        floors: 1,
        riskScore: 20,
        riskLevel: RiskLevelCode.LOW,
        riskOverridden: false,
        facilityType: {
          baseRiskScore: 15, // 15đ -> tổng 20đ
          requiredEquipments: [],
        },
        equipments: [],
        violations: [],
        incidents: [],
      });
      mockPrisma.riskAssessment.create.mockResolvedValue({ id: 'ra-default' });
      mockPrisma.riskScoreHistory.create.mockResolvedValue({ id: 'hist-default' });

      const result = await service.recalculateFacilityRisk('fac-default', {
        performedByUserId: 'admin-1',
        triggerEvent: 'FACILITY_CREATED',
        reason: 'Chấm điểm rủi ro ban đầu khi tạo mới cơ sở',
      });

      expect(result.score).toBe(20);
      expect(mockPrisma.facility.update).not.toHaveBeenCalled();
      expect(mockPrisma.riskScoreHistory.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            scoreBefore: 20,
            scoreAfter: 20,
            triggerEvent: 'FACILITY_CREATED',
          }),
        }),
      );
    });
  });
});
