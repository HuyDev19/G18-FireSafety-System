import { BadRequestException } from '@nestjs/common';
import { RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RiskService } from '../facilities/risk.service';
import { InspectionApprovalService } from './inspection-approval.service';

interface MockPrisma {
  $transaction?: jest.Mock;
  inspection: {
    findUnique: jest.Mock; update: jest.Mock; updateMany: jest.Mock;
  };
}

interface MockRiskService {
  recalculateFacilityRisk: jest.Mock;
}

describe('InspectionApprovalService - REJECTED', () => {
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
    } as any;
    riskService = { recalculateFacilityRisk: jest.fn() };
    auditService = { createLog: jest.fn().mockResolvedValue(null) };
    service = new InspectionApprovalService(
      prisma as unknown as PrismaService,
      auditService as unknown as AuditService,
      riskService as unknown as RiskService,
    );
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

  it('REJECTED không có reviewNote -> 400, không gọi updateMany', async () => {
    prisma.inspection.findUnique.mockResolvedValue(baseInspection);
    await expect(
      service.approve(adminUser, 'ins-1', { decision: 'REJECTED' }, '1.2.3.4'),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.inspection.updateMany).not.toHaveBeenCalled();
    expect(auditService.createLog).not.toHaveBeenCalled();
  });

  it('REJECTED chỉ có khoảng trắng -> 400, không gọi updateMany', async () => {
    prisma.inspection.findUnique.mockResolvedValue(baseInspection);
    await expect(
      service.approve(adminUser, 'ins-1', {
        decision: 'REJECTED', reviewNote: '   ',
      }, '1.2.3.4'),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.inspection.updateMany).not.toHaveBeenCalled();
    expect(auditService.createLog).not.toHaveBeenCalled();
  });
});
