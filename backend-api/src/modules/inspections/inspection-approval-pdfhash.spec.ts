import { RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RiskService } from '../facilities/risk.service';
import { InspectionApprovalService } from './inspection-approval.service';
import { buildInspectionHash } from './inspection-rules';

interface MockPrisma {
  $transaction?: jest.Mock;
  inspection: {
    findUnique: jest.Mock; update: jest.Mock; updateMany: jest.Mock;
  };
  inspectionSchedule: { update: jest.Mock };
  facility: { update: jest.Mock };
  violation: { findFirst: jest.Mock };
  riskScoreHistory: { updateMany: jest.Mock };
}

interface MockRiskService {
  recalculateFacilityRisk: jest.Mock;
}

describe('InspectionApprovalService - pdfHash', () => {
  let service: InspectionApprovalService;
  let prisma: MockPrisma;
  let riskService: MockRiskService;
  let auditService: { createLog: jest.Mock };

  const adminUser: AuthenticatedUser = {
    id: 'a1', role: RoleCode.ADMIN, areaCode: null,
    email: 'a@b.vn', fullName: 'Admin',
  };

  beforeEach(() => {
    prisma = {
      $transaction: jest.fn().mockImplementation(async (fn: any) => fn(prisma)),
      inspection: { findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
      inspectionSchedule: { update: jest.fn() },
      facility: { update: jest.fn() },
      violation: { findFirst: jest.fn() },
      riskScoreHistory: { updateMany: jest.fn() },
    } as any;
    riskService = { recalculateFacilityRisk: jest.fn() };
    auditService = { createLog: jest.fn().mockResolvedValue(null) };
    service = new InspectionApprovalService(
      prisma as unknown as PrismaService,
      auditService as unknown as AuditService,
      riskService as unknown as RiskService,
    );
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const baseInspection = {
    id: 'ins-1', scheduleId: 'sch-1', facilityId: 'fac-1',
    status: 'SUBMITTED', score: 80, result: 'PASSED',
    conclusion: 'Đáp ứng', remediationDeadline: null,
    facility: {
      id: 'fac-1', district: 'Quận 1', riskScore: 58, riskLevel: 'MEDIUM',
      facilityTypeId: null,
    },
    items: [],
  };

  it('pdfHash dùng đúng conclusion của biên bản', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-08T10:00:00.000Z'));
    prisma.inspection.findUnique.mockResolvedValueOnce(baseInspection);
    prisma.inspection.findUnique.mockResolvedValue({
      ...baseInspection, status: 'APPROVED',
    });
    prisma.inspection.updateMany.mockResolvedValue({ count: 1 });
    prisma.violation.findFirst.mockResolvedValue(null);
    const pdfHashData: string[] = [];
    prisma.inspection.update.mockImplementation(async (args: any) => {
      if (args.data && args.data.pdfHash) {
        pdfHashData.push(args.data.pdfHash);
      }
      return { ...baseInspection, status: 'APPROVED', pdfHash: args.data.pdfHash };
    });
    prisma.inspectionSchedule.update.mockResolvedValue({ id: 'sch-1', status: 'COMPLETED' });
    prisma.facility.update.mockResolvedValue({ id: 'fac-1' });
    riskService.recalculateFacilityRisk.mockResolvedValue({
      appliedScore: 66, appliedRiskLevel: 'HIGH', overriddenPreserved: false,
    });
    prisma.riskScoreHistory.updateMany.mockResolvedValue({ count: 1 });

    const expectedHash = buildInspectionHash({
      id: 'ins-1',
      approvedAt: '2026-12-08T10:00:00.000Z',
      facilityId: 'fac-1',
      scheduleId: 'sch-1',
      conclusion: 'Đáp ứng',
      items: [],
    });

    await service.approve(adminUser, 'ins-1', {
      decision: 'APPROVED', reviewNote: 'Ghi chú phê duyệt',
    }, '1.2.3.4');
    expect(pdfHashData[0]).toBe(expectedHash);
    jest.useRealTimers();
  });

  it('reviewNote khác nhau thì hash KHÔNG đổi', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-08T10:00:00.000Z'));
    prisma.inspection.findUnique.mockResolvedValueOnce(baseInspection);
    prisma.inspection.findUnique.mockResolvedValue({
      ...baseInspection, status: 'APPROVED',
    });
    prisma.inspection.updateMany.mockResolvedValue({ count: 1 });
    prisma.violation.findFirst.mockResolvedValue(null);
    const pdfHashData: string[] = [];
    prisma.inspection.update.mockImplementation(async (args: any) => {
      if (args.data && args.data.pdfHash) {
        pdfHashData.push(args.data.pdfHash);
      }
      return { ...baseInspection, status: 'APPROVED', pdfHash: args.data.pdfHash };
    });
    prisma.inspectionSchedule.update.mockResolvedValue({ id: 'sch-1', status: 'COMPLETED' });
    prisma.facility.update.mockResolvedValue({ id: 'fac-1' });
    riskService.recalculateFacilityRisk.mockResolvedValue({
      appliedScore: 66, appliedRiskLevel: 'HIGH', overriddenPreserved: false,
    });
    prisma.riskScoreHistory.updateMany.mockResolvedValue({ count: 1 });

    const expectedHash = buildInspectionHash({
      id: 'ins-1',
      approvedAt: '2026-12-08T10:00:00.000Z',
      facilityId: 'fac-1',
      scheduleId: 'sch-1',
      conclusion: 'Đáp ứng',
      items: [],
    });

    await service.approve(adminUser, 'ins-1', {
      decision: 'APPROVED', reviewNote: 'Ghi chú A',
    }, '1.2.3.4');
    await service.approve(adminUser, 'ins-1', {
      decision: 'APPROVED', reviewNote: 'Ghi chú B',
    }, '1.2.3.4');

    expect(pdfHashData.length).toBe(2);
    expect(pdfHashData[0]).toBe(expectedHash);
    expect(pdfHashData[1]).toBe(expectedHash);
    jest.useRealTimers();
  });
});
