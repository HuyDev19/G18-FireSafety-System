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

describe('InspectionApprovalService', () => {
  let service: InspectionApprovalService;
  let prisma: MockPrisma;
  let riskService: MockRiskService;
  let auditService: { createLog: jest.Mock };

  const adminUser: AuthenticatedUser = {
    id: 'a1', role: RoleCode.ADMIN, areaCode: null,
    email: 'a@b.vn', fullName: 'Admin',
  };
  const leaderScoped: AuthenticatedUser = {
    id: 'l1', role: RoleCode.LEADER, areaCode: 'Quận 1',
    email: 'l@b.vn', fullName: 'Leader',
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

  describe('approve', () => {
    it('không tìm thấy biên bản -> 404', async () => {
      prisma.inspection.findUnique.mockResolvedValue(null);
      await expect(
        service.approve(adminUser, 'ins-1', { decision: 'APPROVED' }, '1.2.3.4'),
      ).rejects.toThrow(NotFoundException);
    });

    it('REJECTED hợp lệ không sinh violation, không gọi risk', async () => {
      prisma.inspection.findUnique.mockResolvedValueOnce(baseInspection);
      const updated = { ...baseInspection, status: 'REJECTED', reviewNote: 'Sai' };
      prisma.inspection.findUnique.mockResolvedValue(updated);
      const res = await service.approve(adminUser, 'ins-1', {
        decision: 'REJECTED', reviewNote: 'Sai',
      }, '1.2.3.4');
      expect(res.inspection.status).toBe('REJECTED');
      expect(res.violations).toEqual([]);
      expect(riskService.recalculateFacilityRisk).not.toHaveBeenCalled();
      expect(auditService.createLog).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'REJECT_INSPECTION', ipAddress: '1.2.3.4' }),
      );
    });

    it('updateMany count 0 -> 400, không tạo violation, không gọi risk', async () => {
      prisma.inspection.findUnique.mockResolvedValueOnce(baseInspection);
      prisma.inspection.updateMany.mockResolvedValue({ count: 0 });
      await expect(
        service.approve(adminUser, 'ins-1', { decision: 'APPROVED' }, '1.2.3.4'),
      ).rejects.toThrow(
        'Biên bản đã được xử lý hoặc không ở trạng thái chờ duyệt',
      );
      expect(prisma.violation.create).not.toHaveBeenCalled();
      expect(riskService.recalculateFacilityRisk).not.toHaveBeenCalled();
    });

    it('APPROVED tạo 1 Violation cho item FAIL mandatory', async () => {
      prisma.inspection.findUnique.mockResolvedValueOnce({
        ...baseInspection,
        items: [
          {
            id: 'item-1', criteriaId: 'c1', result: 'FAIL', note: null,
            imageUrls: [],
            criteria: { id: 'c1', content: 'Bình chữa cháy', isMandatory: true },
          },
        ],
        remediationDeadline: null,
      });
      const updated = { ...baseInspection, status: 'APPROVED', pdfHash: 'abc123' };
      prisma.inspection.findUnique.mockResolvedValue(updated);
      prisma.violation.findFirst.mockResolvedValue(null);
      prisma.violation.create.mockResolvedValue({
        id: 'v1', facilityId: 'fac-1', inspectionId: 'ins-1',
        description: 'Bình chữa cháy', severity: 'MAJOR',
        legalBasis: 'Nghị định 106/2025/NĐ-CP',
        deadline: new Date('2026-12-17T00:00:00.000Z'), status: 'OPEN',
        evidenceImageUrls: [],
      });
      prisma.inspectionSchedule.update.mockResolvedValue({ id: 'sch-1', status: 'COMPLETED' });
      prisma.facility.update.mockResolvedValue({ id: 'fac-1', lastInspectedAt: new Date() });
      prisma.riskScoreHistory.updateMany.mockResolvedValue({ count: 1 });

      const res = await service.approve(adminUser, 'ins-1', { decision: 'APPROVED' }, '1.2.3.4');
      expect(res.inspection.status).toBe('APPROVED');
      expect(res.violations.length).toBe(1);
      expect(res.violations[0].severity).toBe('MAJOR');
      expect(res.risk.scoreAfter).toBe(66);
      expect(res.risk.riskLevel).toBe('HIGH');
      expect(auditService.createLog).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'APPROVE_INSPECTION', ipAddress: '1.2.3.4' }),
      );
    });

    it('chạy lần 2 khi đã có violation không sinh trùng', async () => {
      prisma.inspection.findUnique.mockResolvedValueOnce({
        ...baseInspection,
        items: [
          {
            id: 'item-1', criteriaId: 'c1', result: 'FAIL', note: null,
            imageUrls: [],
            criteria: { id: 'c1', content: 'X', isMandatory: true },
          },
        ],
        remediationDeadline: null,
      });
      const updated = { ...baseInspection, status: 'APPROVED', pdfHash: 'abc' };
      prisma.inspection.findUnique.mockResolvedValue(updated);
      prisma.violation.findFirst.mockResolvedValue({ id: 'v-existing' });
      prisma.inspectionSchedule.update.mockResolvedValue({ id: 'sch-1', status: 'COMPLETED' });
      prisma.facility.update.mockResolvedValue({ id: 'fac-1' });
      prisma.riskScoreHistory.updateMany.mockResolvedValue({ count: 1 });

      await service.approve(adminUser, 'ins-1', { decision: 'APPROVED' }, '1.2.3.4');
      expect(prisma.violation.create).not.toHaveBeenCalled();
    });

    it('schedule -> COMPLETED, Facility.lastInspectedAt cập nhật', async () => {
      prisma.inspection.findUnique.mockResolvedValueOnce(baseInspection);
      const updated = { ...baseInspection, status: 'APPROVED', pdfHash: 'abc' };
      prisma.inspection.findUnique.mockResolvedValue(updated);
      prisma.violation.findFirst.mockResolvedValue(null);
      prisma.inspectionSchedule.update.mockResolvedValue({ id: 'sch-1', status: 'COMPLETED' });
      prisma.facility.update.mockResolvedValue({ id: 'fac-1', lastInspectedAt: new Date() });
      prisma.riskScoreHistory.updateMany.mockResolvedValue({ count: 1 });

      await service.approve(adminUser, 'ins-1', { decision: 'APPROVED' }, '1.2.3.4');
      expect(prisma.inspectionSchedule.update).toHaveBeenCalledWith({
        where: { id: 'sch-1' },
        data: { status: 'COMPLETED' },
      });
      expect(prisma.facility.update).toHaveBeenCalledWith({
        where: { id: 'fac-1' },
        data: {
          lastInspectedAt: expect.any(Date),
          nextInspectionDue: expect.any(Date),
        },
      });
    });

    it('pdfHash được lưu', async () => {
      prisma.inspection.findUnique.mockResolvedValueOnce(baseInspection);
      const updated = { ...baseInspection, status: 'APPROVED', pdfHash: 'a'.repeat(64) };
      prisma.inspection.findUnique.mockResolvedValue(updated);
      prisma.violation.findFirst.mockResolvedValue(null);
      prisma.inspectionSchedule.update.mockResolvedValue({ id: 'sch-1', status: 'COMPLETED' });
      prisma.facility.update.mockResolvedValue({ id: 'fac-1' });
      prisma.riskScoreHistory.updateMany.mockResolvedValue({ count: 1 });

      const res = await service.approve(adminUser, 'ins-1', { decision: 'APPROVED' }, '1.2.3.4');
      expect(res.inspection.pdfHash).toMatch(/^[0-9a-f]{64}$/);
    });

    it('LEADER ngoài địa bàn -> 403', async () => {
      prisma.inspection.findUnique.mockResolvedValueOnce({
        ...baseInspection, facility: { ...baseInspection.facility, district: 'Quận 3' },
      });
      await expect(
        service.approve(leaderScoped, 'ins-1', { decision: 'APPROVED' }, '1.2.3.4'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('CS-HCM-BTA-001 (1 FAIL mandatory) -> scoreBefore 58, scoreAfter 66, HIGH', async () => {
      prisma.inspection.findUnique.mockResolvedValueOnce({
        ...baseInspection,
        facility: { ...baseInspection.facility, riskScore: 58, riskLevel: 'MEDIUM' },
        items: [
          {
            id: 'item-1', criteriaId: 'c1', result: 'FAIL', note: null,
            imageUrls: [],
            criteria: { id: 'c1', content: 'Tiêu chí bắt buộc', isMandatory: true },
          },
        ],
        remediationDeadline: null,
      });
      const updated = { ...baseInspection, status: 'APPROVED', pdfHash: 'abc' };
      prisma.inspection.findUnique.mockResolvedValue(updated);
      prisma.violation.findFirst.mockResolvedValue(null);
      prisma.violation.create.mockResolvedValue({
        id: 'v1', facilityId: 'fac-1', inspectionId: 'ins-1',
        description: 'Tiêu chí bắt buộc', severity: 'MAJOR',
        legalBasis: 'Nghị định 106/2025/NĐ-CP',
        deadline: new Date('2026-12-17T00:00:00.000Z'), status: 'OPEN',
        evidenceImageUrls: [],
      });
      prisma.inspectionSchedule.update.mockResolvedValue({ id: 'sch-1', status: 'COMPLETED' });
      prisma.facility.update.mockResolvedValue({ id: 'fac-1' });
      prisma.riskScoreHistory.updateMany.mockResolvedValue({ count: 1 });

      const res = await service.approve(adminUser, 'ins-1', { decision: 'APPROVED' }, '1.2.3.4');
      expect(res.risk.scoreBefore).toBe(58);
      expect(res.risk.scoreAfter).toBe(66);
      expect(res.risk.riskLevel).toBe('HIGH');
    });
  });
});
