import {
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { InspectionDraftService } from './inspection-draft.service';

interface MockPrisma {
  $transaction?: jest.Mock;
  inspectionSchedule: { findUnique: jest.Mock; update: jest.Mock };
  inspection: {
    findUnique: jest.Mock; upsert: jest.Mock; update: jest.Mock;
    findUniqueOrThrow?: jest.Mock;
  };
  inspectionItem: { deleteMany: jest.Mock; createMany: jest.Mock };
  inspectionCriteria: { findMany: jest.Mock };
}

describe('InspectionDraftService', () => {
  let draftService: InspectionDraftService;
  let prisma: MockPrisma;
  let auditService: { createLog: jest.Mock };

  const adminUser: AuthenticatedUser = {
    id: 'a1', role: RoleCode.ADMIN, areaCode: null,
    email: 'a@b.vn', fullName: 'Admin',
  };
  const inspectorAssigned: AuthenticatedUser = {
    id: 'i1', role: RoleCode.INSPECTOR, areaCode: 'Quận 1',
    email: 'i@b.vn', fullName: 'Inspector',
  };
  const inspectorOther: AuthenticatedUser = {
    id: 'i2', role: RoleCode.INSPECTOR, areaCode: 'Quận 1',
    email: 'j@b.vn', fullName: 'Other',
  };

  beforeEach(() => {
    prisma = {
      $transaction: jest.fn().mockImplementation(async (fn: any) => fn(prisma)),
      inspectionSchedule: { findUnique: jest.fn(), update: jest.fn() },
      inspection: {
        findUnique: jest.fn(), upsert: jest.fn(), update: jest.fn(),
        findUniqueOrThrow: jest.fn(),
      },
      inspectionItem: { deleteMany: jest.fn(), createMany: jest.fn() },
      inspectionCriteria: { findMany: jest.fn() },
    };
    auditService = { createLog: jest.fn().mockResolvedValue(null) };
    draftService = new InspectionDraftService(
      prisma as unknown as PrismaService,
      auditService as unknown as AuditService,
    );
  });

  const scheduleMock = {
    id: 'sch-1', facilityId: 'fac-1', inspectorId: 'i1', status: 'PLANNED',
    facility: { id: 'fac-1', facilityTypeId: null },
  };

  describe('saveDraft', () => {
    it('tạo mới biên bản DRAFT', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue(scheduleMock);
      prisma.inspection.findUnique.mockResolvedValue(null);
      const created = {
        id: 'ins-1', scheduleId: 'sch-1', facilityId: 'fac-1',
        inspectorId: 'i1', status: 'DRAFT', score: null, result: null,
      };
      prisma.inspection.upsert.mockResolvedValue(created);
      prisma.inspection.findUniqueOrThrow.mockResolvedValue(created);
      const res = await draftService.saveDraft(inspectorAssigned, 'sch-1', {
        attendees: ['Nguyen A'], items: [],
      }, '1.2.3.4');
      expect(res.status).toBe('DRAFT');
      expect(auditService.createLog).toHaveBeenCalledWith(
        expect.objectContaining({ ipAddress: '1.2.3.4' }),
      );
    });

    it('draft chỉ gửi conclusion -> update ko chứa attendees', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue(scheduleMock);
      prisma.inspection.findUnique.mockResolvedValue({
        id: 'ins-1', status: 'DRAFT', score: null,
      });
      prisma.inspectionCriteria.findMany.mockResolvedValue([]);
      const upsertMock = prisma.inspection.upsert as jest.Mock;
      upsertMock.mockResolvedValue({
        id: 'ins-1', scheduleId: 'sch-1', status: 'DRAFT',
      });
      prisma.inspection.findUniqueOrThrow.mockResolvedValue({
        id: 'ins-1', status: 'DRAFT',
      });
      await draftService.saveDraft(inspectorAssigned, 'sch-1', {
        conclusion: 'Đáp ứng',
      }, '1.2.3.4');
      const updateData = upsertMock.mock.calls[0][0].update;
      expect(updateData.attendees).toBeUndefined();
      expect(updateData.representativeName).toBeUndefined();
      expect(updateData.remediationDeadline).toBeUndefined();
      expect(updateData.conclusion).toBe('Đáp ứng');
      expect(updateData.status).toBe('DRAFT');
    });

    it('draft trả items mới sau khi thay', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue(scheduleMock);
      prisma.inspection.findUnique.mockResolvedValue(null);
      prisma.inspectionCriteria.findMany.mockResolvedValue([{ id: 'c1' }]);
      const created = {
        id: 'ins-1', scheduleId: 'sch-1', facilityId: 'fac-1',
        inspectorId: 'i1', status: 'DRAFT',
      };
      prisma.inspection.upsert.mockResolvedValue(created);
      const refreshed = { ...created, items: [{ criteriaId: 'c1', result: 'PASS' }] };
      prisma.inspection.findUniqueOrThrow.mockResolvedValue(refreshed);
      const res = await draftService.saveDraft(inspectorAssigned, 'sch-1', {
        attendees: [], items: [{ criteriaId: 'c1', result: 'PASS' }],
      }, '1.2.3.4');
      expect(res.items).toHaveLength(1);
      expect(res.items[0].criteriaId).toBe('c1');
    });

    it('draft khi APPROVED -> 400', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue(scheduleMock);
      prisma.inspection.findUnique.mockResolvedValue({
        id: 'ins-1', status: 'APPROVED', score: 80,
      });
      await expect(
        draftService.saveDraft(inspectorAssigned, 'sch-1', {
          attendees: [], items: [],
        }, '1.2.3.4'),
      ).rejects.toThrow(BadRequestException);
    });

    it('draft khi SUBMITTED -> 400', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue(scheduleMock);
      prisma.inspection.findUnique.mockResolvedValue({
        id: 'ins-1', status: 'SUBMITTED', score: 80,
      });
      await expect(
        draftService.saveDraft(inspectorAssigned, 'sch-1', {
          attendees: [], items: [],
        }, '1.2.3.4'),
      ).rejects.toThrow(BadRequestException);
    });

    it('REJECTED -> quay về DRAFT', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue(scheduleMock);
      prisma.inspection.findUnique.mockResolvedValue({
        id: 'ins-1', status: 'REJECTED', reviewNote: 'Sai', score: null,
      });
      prisma.inspection.upsert.mockResolvedValue({
        id: 'ins-1', status: 'DRAFT', score: null, result: null,
      });
      prisma.inspection.findUniqueOrThrow.mockResolvedValue({
        id: 'ins-1', status: 'DRAFT',
      });
      const res = await draftService.saveDraft(inspectorAssigned, 'sch-1', {
        attendees: ['Nguyen A'], items: [],
      }, '1.2.3.4');
      expect(res.status).toBe('DRAFT');
    });

    it('INSPECTOR không phải người được phân công -> 403', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue(scheduleMock);
      await expect(
        draftService.saveDraft(inspectorOther, 'sch-1', {
          attendees: [], items: [],
        }, '1.2.3.4'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('criteriaId trùng -> 400', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue(scheduleMock);
      prisma.inspection.findUnique.mockResolvedValue(null);
      await expect(
        draftService.saveDraft(inspectorAssigned, 'sch-1', {
          attendees: [],
          items: [
            { criteriaId: 'c1', result: 'PASS' },
            { criteriaId: 'c1', result: 'FAIL' },
          ],
        }, '1.2.3.4'),
      ).rejects.toThrow(BadRequestException);
    });

    it('criteriaId không tồn tại -> 400', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue(scheduleMock);
      prisma.inspection.findUnique.mockResolvedValue(null);
      prisma.inspectionCriteria.findMany.mockResolvedValue([{ id: 'c2' }]);
      await expect(
        draftService.saveDraft(inspectorAssigned, 'sch-1', {
          attendees: [],
          items: [
            { criteriaId: 'c1', result: 'PASS' },
            { criteriaId: 'c2', result: 'FAIL' },
          ],
        }, '1.2.3.4'),
      ).rejects.toThrow(BadRequestException);
    });

    it('lịch PLANNED -> IN_PROGRESS sau draft', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue(scheduleMock);
      prisma.inspection.findUnique.mockResolvedValue(null);
      prisma.inspection.upsert.mockResolvedValue({
        id: 'ins-1', status: 'DRAFT', score: null, result: null,
      });
      prisma.inspection.findUniqueOrThrow.mockResolvedValue({
        id: 'ins-1', status: 'DRAFT',
      });
      prisma.inspectionSchedule.update.mockResolvedValue({ id: 'sch-1', status: 'IN_PROGRESS' });
      await draftService.saveDraft(inspectorAssigned, 'sch-1', {
        attendees: [], items: [],
      }, '1.2.3.4');
      expect(prisma.inspectionSchedule.update).toHaveBeenCalledWith({
        where: { id: 'sch-1' },
        data: { status: 'IN_PROGRESS' },
      });
    });
  });
});
