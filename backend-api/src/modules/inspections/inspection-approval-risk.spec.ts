import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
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
  inspectionSchedule: { update: jest.Mock };
  facility: { update: jest.Mock };
  violation: { findFirst: jest.Mock; create: jest.Mock };
  riskScoreHistory: { updateMany: jest.Mock };
}

interface MockRiskService {
  recalculateFacilityRisk: jest.Mock;
}

describe('InspectionApprovalService - risk & deadline', () => {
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
      inspection: { findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
      inspectionSchedule: { update: jest.fn() },
      facility: { update: jest.fn() },
      violation: { findFirst: jest.fn(), create: jest.fn() },
      riskScoreHistory: { updateMany: jest.fn() },
    } as any;
    prisma.$transaction = jest.fn().mockImplementation(async (fn: any) => fn(prisma));
    prisma.inspection.updateMany.mockResolvedValue({ count: 1 });
    riskService = { recalculateFacilityRisk: jest.fn().mockResolvedValue({
      appliedScore: 66, appliedRiskLevel: 'HIGH', overriddenPreserved: false,
    }) };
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

  it('violation.deadline = remediationDeadline khi có', async () => {
    const deadline = new Date('2026-12-20T08:00:00.000Z');
    prisma.inspection.findUnique.mockResolvedValueOnce({
      ...baseInspection,
      items: [
        {
          id: 'item-1', criteriaId: 'c1', result: 'FAIL', note: null,
          imageUrls: [],
          criteria: { id: 'c1', content: 'Tiêu chí A', isMandatory: true },
        },
      ],
      remediationDeadline: deadline.toISOString(),
    });
    const updated = { ...baseInspection, status: 'APPROVED', pdfHash: 'abc' };
    prisma.inspection.findUnique.mockResolvedValue(updated);
    prisma.violation.findFirst.mockResolvedValue(null);
    const created: any = [];
    prisma.violation.create.mockImplementation(async (args: any) => {
      created.push(args.data);
      return args.data;
    });
    prisma.inspectionSchedule.update.mockResolvedValue({ id: 'sch-1', status: 'COMPLETED' });
    prisma.facility.update.mockResolvedValue({ id: 'fac-1' });
    prisma.riskScoreHistory.updateMany.mockResolvedValue({ count: 1 });

    await service.approve(adminUser, 'ins-1', { decision: 'APPROVED' }, '1.2.3.4');
    expect(created.length).toBe(1);
    expect(created[0].deadline).toEqual(deadline);
  });

  it('violation.deadline fallback +7 ngày khi remediationDeadline null', async () => {
    prisma.inspection.findUnique.mockResolvedValueOnce({
      ...baseInspection,
      items: [
        {
          id: 'item-1', criteriaId: 'c1', result: 'FAIL', note: null,
          imageUrls: [],
          criteria: { id: 'c1', content: 'Tiêu chí A', isMandatory: true },
        },
      ],
      remediationDeadline: null,
    });
    const updated = { ...baseInspection, status: 'APPROVED', pdfHash: 'abc' };
    prisma.inspection.findUnique.mockResolvedValue(updated);
    prisma.violation.findFirst.mockResolvedValue(null);
    const created: any = [];
    prisma.violation.create.mockImplementation(async (args: any) => {
      created.push(args.data);
      return args.data;
    });
    prisma.inspectionSchedule.update.mockResolvedValue({ id: 'sch-1', status: 'COMPLETED' });
    prisma.facility.update.mockResolvedValue({ id: 'fac-1' });
    prisma.riskScoreHistory.updateMany.mockResolvedValue({ count: 1 });

    const now = new Date();
    await service.approve(adminUser, 'ins-1', { decision: 'APPROVED' }, '1.2.3.4');
    expect(created.length).toBe(1);
    const expectedDeadline = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const diff = Math.abs(created[0].deadline.getTime() - expectedDeadline.getTime());
    expect(diff).toBeLessThan(60000);
  });

  it('AuditLog nhận đúng ipAddress', async () => {
    prisma.inspection.findUnique.mockResolvedValueOnce(baseInspection);
    const updated = { ...baseInspection, status: 'APPROVED', pdfHash: 'abc' };
    prisma.inspection.findUnique.mockResolvedValue(updated);
    prisma.violation.findFirst.mockResolvedValue(null);
    prisma.inspectionSchedule.update.mockResolvedValue({ id: 'sch-1', status: 'COMPLETED' });
    prisma.facility.update.mockResolvedValue({ id: 'fac-1' });
    prisma.riskScoreHistory.updateMany.mockResolvedValue({ count: 1 });

    await service.approve(adminUser, 'ins-1', { decision: 'APPROVED' }, '5.6.7.8');
    expect(auditService.createLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'APPROVE_INSPECTION', ipAddress: '5.6.7.8' }),
    );
  });

  it('AuditLog REJECT_INSPECTION nhận đúng ipAddress', async () => {
    prisma.inspection.findUnique.mockResolvedValueOnce(baseInspection);
    const updated = { ...baseInspection, status: 'REJECTED', reviewNote: 'Sai' };
    prisma.inspection.findUnique.mockResolvedValue(updated);
    await service.approve(adminUser, 'ins-1', {
      decision: 'REJECTED', reviewNote: 'Sai',
    }, '9.9.9.9');
    expect(auditService.createLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'REJECT_INSPECTION', ipAddress: '9.9.9.9' }),
    );
  });

  it('không tìm thấy biên bản -> 404', async () => {
    prisma.inspection.findUnique.mockResolvedValue(null);
    await expect(
      service.approve(adminUser, 'ins-1', { decision: 'APPROVED' }, '1.2.3.4'),
    ).rejects.toThrow(NotFoundException);
  });

  it('LEADER ngoài địa bàn -> 403', async () => {
    const leaderScoped: AuthenticatedUser = {
      id: 'l1', role: RoleCode.LEADER, areaCode: 'Quận 1',
      email: 'l@b.vn', fullName: 'Leader',
    };
    prisma.inspection.findUnique.mockResolvedValueOnce({
      ...baseInspection, facility: { ...baseInspection.facility, district: 'Quận 3' },
    });
    await expect(
      service.approve(leaderScoped, 'ins-1', { decision: 'APPROVED' }, '1.2.3.4'),
    ).rejects.toThrow(ForbiddenException);
  });
});
