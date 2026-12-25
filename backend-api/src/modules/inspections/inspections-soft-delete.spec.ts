import { NotFoundException } from '@nestjs/common';
import { RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RiskService } from '../facilities/risk.service';
import { InspectionApprovalService } from './inspection-approval.service';
import { InspectionDraftService } from './inspection-draft.service';
import { InspectionSubmitService } from './inspection-submit.service';
import { InspectionsService } from './inspections.service';

interface MockInspectionPrisma {
  $transaction: jest.Mock;
  inspectionSchedule: { findUnique: jest.Mock; update: jest.Mock };
  inspection: {
    findUnique: jest.Mock;
    upsert: jest.Mock;
    update: jest.Mock;
    updateMany: jest.Mock;
    findUniqueOrThrow: jest.Mock;
  };
  inspectionItem: { deleteMany: jest.Mock; createMany: jest.Mock };
  inspectionCriteria: { findMany: jest.Mock };
  facility: { update: jest.Mock };
  violation: { findFirst: jest.Mock; create: jest.Mock };
  riskScoreHistory: { updateMany: jest.Mock };
}

describe('Inspections - chặn cơ sở đã xóa mềm (BUG-QA-06)', () => {
  const deletedAt = new Date('2026-12-20T06:00:00.000Z');

  const adminUser: AuthenticatedUser = {
    id: 'a1',
    role: RoleCode.ADMIN,
    areaCode: null,
    email: 'admin@pccc.gov.vn',
    fullName: 'Quản trị viên',
  };
  const leaderScoped: AuthenticatedUser = {
    id: 'l1',
    role: RoleCode.LEADER,
    areaCode: 'Quận 1',
    email: 'leader.q1@pccc.gov.vn',
    fullName: 'Lãnh đạo Quận 1',
  };
  const inspectorUser: AuthenticatedUser = {
    id: 'i1',
    role: RoleCode.INSPECTOR,
    areaCode: 'Quận 1',
    email: 'canbo@pccc.gov.vn',
    fullName: 'Cán bộ Quận 1',
  };
  const ownerOther: AuthenticatedUser = {
    id: 'o-other',
    role: RoleCode.OWNER,
    areaCode: null,
    email: 'owner.other@example.com',
    fullName: 'Chủ cơ sở khác',
  };

  let prisma: MockInspectionPrisma;
  let auditService: { createLog: jest.Mock };
  let riskService: { recalculateFacilityRisk: jest.Mock };
  let inspectionsService: InspectionsService;
  let draftService: InspectionDraftService;
  let submitService: InspectionSubmitService;
  let approvalService: InspectionApprovalService;

  beforeEach(() => {
    prisma = {
      $transaction: jest.fn(),
      inspectionSchedule: { findUnique: jest.fn(), update: jest.fn() },
      inspection: {
        findUnique: jest.fn(),
        upsert: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
        findUniqueOrThrow: jest.fn(),
      },
      inspectionItem: { deleteMany: jest.fn(), createMany: jest.fn() },
      inspectionCriteria: { findMany: jest.fn() },
      facility: { update: jest.fn() },
      violation: { findFirst: jest.fn(), create: jest.fn() },
      riskScoreHistory: { updateMany: jest.fn() },
    };
    prisma.$transaction.mockImplementation(
      async (fn: (tx: MockInspectionPrisma) => Promise<unknown>) => fn(prisma),
    );
    auditService = { createLog: jest.fn().mockResolvedValue(null) };
    riskService = { recalculateFacilityRisk: jest.fn() };

    const prismaArg = prisma as unknown as PrismaService;
    const auditArg = auditService as unknown as AuditService;
    const riskArg = riskService as unknown as RiskService;

    inspectionsService = new InspectionsService(prismaArg);
    draftService = new InspectionDraftService(prismaArg, auditArg);
    submitService = new InspectionSubmitService(prismaArg, auditArg);
    approvalService = new InspectionApprovalService(prismaArg, auditArg, riskArg);
  });

  describe('InspectionsService.getInspection', () => {
    const deletedInspection = {
      id: 'ins-del',
      scheduleId: 'sch-del',
      facilityId: 'fac-del',
      inspectorId: 'i-other',
      status: 'SUBMITTED',
      facility: {
        id: 'fac-del',
        code: 'CS-DEL',
        name: 'Cơ sở đã xóa',
        district: 'Quận 10',
        ownerUserId: 'o1',
        deletedAt,
      },
    };

    it('cơ sở đã xóa mềm -> 404 với ADMIN, OWNER khác, INSPECTOR khác và LEADER ngoài địa bàn', async () => {
      prisma.inspection.findUnique.mockResolvedValue(deletedInspection);

      for (const user of [adminUser, ownerOther, inspectorUser, leaderScoped]) {
        await expect(
          inspectionsService.getInspection(user, 'ins-del'),
        ).rejects.toThrow(NotFoundException);
      }
    });

    it('cơ sở đang hoạt động (deletedAt = null) -> trả về facility không chứa khóa deletedAt', async () => {
      prisma.inspection.findUnique.mockResolvedValue({
        id: 'ins-ok',
        scheduleId: 'sch-ok',
        facilityId: 'fac-ok',
        inspectorId: 'i1',
        status: 'APPROVED',
        facility: {
          id: 'fac-ok',
          code: 'CS-OK',
          name: 'Cơ sở hoạt động',
          district: 'Quận 1',
          ownerUserId: 'o1',
          deletedAt: null,
        },
      });

      const res = await inspectionsService.getInspection(adminUser, 'ins-ok');

      expect(res.id).toBe('ins-ok');
      expect(res.facility.code).toBe('CS-OK');
      expect('deletedAt' in res.facility).toBe(false);
    });
  });

  describe('InspectionsService.getInspectionBySchedule', () => {
    it('cơ sở đã xóa mềm -> 404 ngay từ lịch, không truy vấn bảng inspection', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue({
        id: 'sch-del',
        facilityId: 'fac-del',
        inspectorId: 'i-other',
        status: 'IN_PROGRESS',
        facility: {
          id: 'fac-del',
          district: 'Quận 10',
          ownerUserId: 'o1',
          deletedAt,
        },
      });

      for (const user of [adminUser, ownerOther, inspectorUser, leaderScoped]) {
        await expect(
          inspectionsService.getInspectionBySchedule(user, 'sch-del'),
        ).rejects.toThrow(NotFoundException);
      }

      expect(prisma.inspection.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('InspectionDraftService.saveDraft', () => {
    it('cơ sở đã xóa mềm -> 404, không chạy transaction và không ghi audit', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue({
        id: 'sch-del',
        facilityId: 'fac-del',
        inspectorId: 'i1',
        status: 'PLANNED',
        facility: { id: 'fac-del', facilityTypeId: 'ft-1', deletedAt },
      });

      await expect(
        draftService.saveDraft(
          inspectorUser,
          'sch-del',
          { attendees: ['Cán bộ A'], items: [] },
          '127.0.0.1',
        ),
      ).rejects.toThrow(NotFoundException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(auditService.createLog).not.toHaveBeenCalled();
    });
  });

  describe('InspectionSubmitService.submit', () => {
    it('cơ sở đã xóa mềm -> 404, không cập nhật biên bản và không ghi audit', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue({
        id: 'sch-del',
        facilityId: 'fac-del',
        inspectorId: 'i1',
        status: 'IN_PROGRESS',
        facility: { id: 'fac-del', facilityTypeId: 'ft-1', deletedAt },
      });

      await expect(
        submitService.submit(inspectorUser, 'sch-del', '127.0.0.1'),
      ).rejects.toThrow(NotFoundException);

      expect(prisma.inspection.findUnique).not.toHaveBeenCalled();
      expect(prisma.inspection.update).not.toHaveBeenCalled();
      expect(auditService.createLog).not.toHaveBeenCalled();
    });
  });

  describe('InspectionApprovalService.approve', () => {
    const deletedSubmitted = {
      id: 'ins-del',
      scheduleId: 'sch-del',
      facilityId: 'fac-del',
      status: 'SUBMITTED',
      score: 70,
      result: 'CONDITIONAL',
      conclusion: 'Cần khắc phục',
      remediationDeadline: null,
      facility: {
        id: 'fac-del',
        district: 'Quận 1',
        riskScore: 58,
        riskLevel: 'MEDIUM',
        facilityTypeId: null,
        deletedAt,
      },
      items: [],
    };

    it('cơ sở đã xóa mềm với APPROVED -> 404, không cập nhật DB, không sinh vi phạm, không tính risk', async () => {
      prisma.inspection.findUnique.mockResolvedValue(deletedSubmitted);

      await expect(
        approvalService.approve(
          adminUser,
          'ins-del',
          { decision: 'APPROVED' },
          '127.0.0.1',
        ),
      ).rejects.toThrow(NotFoundException);

      expect(prisma.inspection.updateMany).not.toHaveBeenCalled();
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(prisma.violation.create).not.toHaveBeenCalled();
      expect(riskService.recalculateFacilityRisk).not.toHaveBeenCalled();
      expect(auditService.createLog).not.toHaveBeenCalled();
    });

    it('cơ sở đã xóa mềm với REJECTED -> 404, không cập nhật DB và không ghi audit', async () => {
      prisma.inspection.findUnique.mockResolvedValue(deletedSubmitted);

      await expect(
        approvalService.approve(
          adminUser,
          'ins-del',
          { decision: 'REJECTED', reviewNote: 'Thiếu ảnh' },
          '127.0.0.1',
        ),
      ).rejects.toThrow(NotFoundException);

      expect(prisma.inspection.updateMany).not.toHaveBeenCalled();
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(prisma.violation.create).not.toHaveBeenCalled();
      expect(riskService.recalculateFacilityRisk).not.toHaveBeenCalled();
      expect(auditService.createLog).not.toHaveBeenCalled();
    });
  });
});
