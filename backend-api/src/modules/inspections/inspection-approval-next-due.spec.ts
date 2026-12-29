import { RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RiskService } from '../facilities/risk.service';
import { InspectionApprovalService } from './inspection-approval.service';

interface MockApprovalPrisma {
  $transaction: jest.Mock;
  inspection: {
    findUnique: jest.Mock;
    update: jest.Mock;
    updateMany: jest.Mock;
  };
  inspectionSchedule: { update: jest.Mock };
  facility: { update: jest.Mock };
  violation: { findFirst: jest.Mock; create: jest.Mock };
  riskScoreHistory: { updateMany: jest.Mock };
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

describe('InspectionApprovalService - cập nhật Facility.nextInspectionDue', () => {
  const fixedNow = new Date('2026-12-26T08:00:00.000Z');
  const adminUser: AuthenticatedUser = {
    id: 'a1',
    role: RoleCode.ADMIN,
    areaCode: null,
    email: 'admin@pccc.gov.vn',
    fullName: 'Quản trị viên',
  };

  let prisma: MockApprovalPrisma;
  let auditService: { createLog: jest.Mock };
  let riskService: { recalculateFacilityRisk: jest.Mock };
  let service: InspectionApprovalService;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(fixedNow);

    prisma = {
      $transaction: jest.fn(),
      inspection: {
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      inspectionSchedule: {
        update: jest.fn().mockResolvedValue({ id: 'sch-1', status: 'COMPLETED' }),
      },
      facility: { update: jest.fn().mockResolvedValue({ id: 'fac-1' }) },
      violation: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn() },
      riskScoreHistory: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    prisma.$transaction.mockImplementation(
      async (fn: (tx: MockApprovalPrisma) => Promise<unknown>) => fn(prisma),
    );
    auditService = { createLog: jest.fn().mockResolvedValue(null) };
    riskService = {
      recalculateFacilityRisk: jest.fn().mockResolvedValue({
        appliedScore: 58,
        appliedRiskLevel: 'MEDIUM',
        overriddenPreserved: false,
      }),
    };
    service = new InspectionApprovalService(
      prisma as unknown as PrismaService,
      auditService as unknown as AuditService,
      riskService as unknown as RiskService,
    );
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const makeInspection = (intervalDays?: number | null) => ({
    id: 'ins-1',
    scheduleId: 'sch-1',
    facilityId: 'fac-1',
    status: 'SUBMITTED',
    score: 100,
    result: 'PASSED',
    conclusion: 'Đáp ứng',
    remediationDeadline: null,
    facility: {
      id: 'fac-1',
      district: 'Quận 1',
      riskScore: 58,
      riskLevel: 'MEDIUM',
      facilityTypeId: 'ft-1',
      deletedAt: null,
      ...(intervalDays === undefined
        ? {}
        : { facilityType: { inspectionIntervalDays: intervalDays } }),
    },
    items: [],
  });

  it(
    'APPROVED với interval 90 ngày -> cập nhật lastInspectedAt và nextInspectionDue +90 ngày',
    async () => {
      const row = makeInspection(90);
      prisma.inspection.findUnique
        .mockResolvedValueOnce(row)
        .mockResolvedValueOnce({
          ...row,
          status: 'APPROVED',
          pdfHash: 'a'.repeat(64),
        });

      await service.approve(
        adminUser,
        'ins-1',
        { decision: 'APPROVED' },
        '127.0.0.1',
      );

      expect(prisma.facility.update).toHaveBeenCalledWith({
        where: { id: 'fac-1' },
        data: {
          lastInspectedAt: fixedNow,
          nextInspectionDue: new Date(fixedNow.getTime() + 90 * MS_PER_DAY),
        },
      });
    },
  );

  it(
    'APPROVED không có facilityType -> mặc định nextInspectionDue = now + 180 ngày',
    async () => {
      const row = makeInspection(undefined);
      prisma.inspection.findUnique
        .mockResolvedValueOnce(row)
        .mockResolvedValueOnce({
          ...row,
          status: 'APPROVED',
          pdfHash: 'b'.repeat(64),
        });

      await service.approve(
        adminUser,
        'ins-1',
        { decision: 'APPROVED' },
        '127.0.0.1',
      );

      expect(prisma.facility.update).toHaveBeenCalledWith({
        where: { id: 'fac-1' },
        data: {
          lastInspectedAt: fixedNow,
          nextInspectionDue: new Date(fixedNow.getTime() + 180 * MS_PER_DAY),
        },
      });
    },
  );

  it(
    'REJECTED -> không gọi tx.facility.update (không đổi lastInspectedAt/nextInspectionDue)',
    async () => {
      const row = makeInspection(90);
      prisma.inspection.findUnique
        .mockResolvedValueOnce(row)
        .mockResolvedValueOnce({
          ...row,
          status: 'REJECTED',
          reviewNote: 'Thiếu thông tin',
        });

      await service.approve(
        adminUser,
        'ins-1',
        { decision: 'REJECTED', reviewNote: 'Thiếu thông tin' },
        '127.0.0.1',
      );

      expect(prisma.facility.update).not.toHaveBeenCalled();
    },
  );
});
