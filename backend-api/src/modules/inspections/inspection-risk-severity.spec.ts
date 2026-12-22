import { RiskLevelCode } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { calculateRiskScoreAndLevel, RiskService } from '../facilities/risk.service';

interface MockRiskPrisma {
  facility: { findFirst: jest.Mock; update: jest.Mock };
  riskAssessment: { create: jest.Mock };
  riskScoreHistory: { create: jest.Mock };
}

function makeFacilityRecord(
  violations: Array<{ severity: string }>,
  incidents: Array<{ incidentType: string }> = [],
  baseRiskScore = 20,
) {
  return {
    id: 'fac-1',
    areaM2: 200,
    floors: 2,
    riskScore: 25,
    riskLevel: RiskLevelCode.LOW,
    riskOverridden: false,
    facilityType: { baseRiskScore, requiredEquipments: [] },
    equipments: [],
    violations,
    incidents,
  };
}

describe('RiskService & calculateRiskScoreAndLevel - trọng số vi phạm và trần điểm', () => {
  let service: RiskService;
  let prisma: MockRiskPrisma;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-20T09:00:00.000Z'));

    prisma = {
      facility: {
        findFirst: jest.fn(),
        update: jest.fn().mockResolvedValue({ id: 'fac-1' }),
      },
      riskAssessment: { create: jest.fn().mockResolvedValue({ id: 'ra-1' }) },
      riskScoreHistory: { create: jest.fn().mockResolvedValue({ id: 'rh-1' }) },
    };
    const audit = { createLog: jest.fn().mockResolvedValue(null) };
    service = new RiskService(
      prisma as unknown as PrismaService,
      audit as unknown as AuditService,
    );
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('MAJOR cộng +8đ vào nhóm 4 theo chuẩn docs/01 và docs/05', async () => {
    prisma.facility.findFirst.mockResolvedValue(makeFacilityRecord([{ severity: 'MAJOR' }]));
    const res = await service.recalculateFacilityRisk('fac-1');

    expect(res.breakdown.historyScore).toBe(8);
    expect(res.appliedScore).toBe(33);
    expect(res.appliedRiskLevel).toBe(RiskLevelCode.LOW);
  });

  it('CRITICAL cộng +8đ (như MAJOR, KHÔNG phải +15đ) vào nhóm 4', async () => {
    prisma.facility.findFirst.mockResolvedValue(makeFacilityRecord([{ severity: 'CRITICAL' }]));
    const res = await service.recalculateFacilityRisk('fac-1');

    expect(res.breakdown.historyScore).toBe(8);
    expect(res.appliedScore).toBe(33);
  });

  it('MINOR cộng +3đ và sự cố cháy FIRE cộng +10đ vào nhóm 4', async () => {
    prisma.facility.findFirst.mockResolvedValueOnce(makeFacilityRecord([{ severity: 'MINOR' }]));
    const minorRes = await service.recalculateFacilityRisk('fac-1');
    expect(minorRes.breakdown.historyScore).toBe(3);

    prisma.facility.findFirst.mockResolvedValueOnce(
      makeFacilityRecord([], [{ incidentType: 'FIRE' }]),
    );
    const fireRes = await service.recalculateFacilityRisk('fac-1');
    expect(fireRes.breakdown.historyScore).toBe(10);
  });

  it('MAJOR + CRITICAL + MINOR + FIRE (= 29) bị chặn trần nhóm 4 là 25', async () => {
    prisma.facility.findFirst.mockResolvedValue(
      makeFacilityRecord(
        [{ severity: 'MAJOR' }, { severity: 'CRITICAL' }, { severity: 'MINOR' }],
        [{ incidentType: 'FIRE' }],
      ),
    );
    const res = await service.recalculateFacilityRisk('fac-1');

    expect(res.breakdown.historyScore).toBe(25);
    expect(res.appliedScore).toBe(50);
    expect(res.appliedRiskLevel).toBe(RiskLevelCode.MEDIUM);
  });

  it('calculateRiskScoreAndLevel chặn trần nhóm 4 = 25 và tổng điểm tối đa = 100', () => {
    const cappedGroup4 = calculateRiskScoreAndLevel({
      baseTypeScore: 10,
      areaM2: 100,
      floors: 1,
      requiredEquipCount: 0,
      missingOrExpiredEquipCount: 0,
      majorViolationCount12m: 4,
      minorViolationCount12m: 2,
      fireIncidentCount12m: 3,
    });
    expect(cappedGroup4.breakdown.historyScore).toBe(25);
    expect(cappedGroup4.score).toBe(40);
    expect(cappedGroup4.riskLevel).toBe(RiskLevelCode.MEDIUM);

    const maxTotal = calculateRiskScoreAndLevel({
      baseTypeScore: 50,
      areaM2: 10000,
      floors: 20,
      requiredEquipCount: 10,
      missingOrExpiredEquipCount: 20,
      majorViolationCount12m: 10,
      minorViolationCount12m: 10,
      fireIncidentCount12m: 5,
    });
    expect(maxTotal.breakdown).toEqual({
      typeScore: 30,
      scaleScore: 20,
      equipmentScore: 25,
      historyScore: 25,
    });
    expect(maxTotal.score).toBe(100);
    expect(maxTotal.riskLevel).toBe(RiskLevelCode.HIGH);
  });

  it('recalculateFacilityRisk lọc chỉ sự cố FIRE trong 12 tháng ở truy vấn Prisma', async () => {
    prisma.facility.findFirst.mockResolvedValue(makeFacilityRecord([], []));
    const res = await service.recalculateFacilityRisk('fac-1');

    const expectedTwelveMonthsAgo = new Date(
      new Date('2026-12-20T09:00:00.000Z').getTime() - 365 * 24 * 60 * 60 * 1000,
    );
    expect(prisma.facility.findFirst).toHaveBeenCalledWith({
      where: { id: 'fac-1', deletedAt: null },
      include: expect.objectContaining({
        violations: {
          where: {
            status: { not: 'RESOLVED' },
            createdAt: { gte: expectedTwelveMonthsAgo },
          },
        },
        incidents: {
          where: {
            occurredAt: { gte: expectedTwelveMonthsAgo },
            incidentType: 'FIRE',
          },
        },
      }),
    });
    expect(res.breakdown.historyScore).toBe(0);
  });
});
