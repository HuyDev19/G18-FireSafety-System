import {
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { InspectionSubmitService } from './inspection-submit.service';

interface MockPrisma {
  inspectionSchedule: { findUnique: jest.Mock };
  inspection: {
    findUnique: jest.Mock; update: jest.Mock;
  };
  inspectionCriteria: { findMany: jest.Mock };
}

describe('InspectionSubmitService', () => {
  let submitService: InspectionSubmitService;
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

  beforeEach(() => {
    prisma = {
      inspectionSchedule: { findUnique: jest.fn() },
      inspection: { findUnique: jest.fn(), update: jest.fn() },
      inspectionCriteria: { findMany: jest.fn() },
    };
    auditService = { createLog: jest.fn().mockResolvedValue(null) };
    submitService = new InspectionSubmitService(
      prisma as unknown as PrismaService,
      auditService as unknown as AuditService,
    );
  });

  const scheduleMock = {
    id: 'sch-1', facilityId: 'fac-1', inspectorId: 'i1', status: 'PLANNED',
    facility: { id: 'fac-1', facilityTypeId: null },
  };

  const inspectionMock = {
    id: 'ins-1', scheduleId: 'sch-1', facilityId: 'fac-1', inspectorId: 'i1',
    status: 'DRAFT', score: null, result: null,
    attendees: ['Nguyen A'],
    remediationDeadline: null,
    items: [
      { criteriaId: 'c1', result: 'PASS', criteria: { id: 'c1', isMandatory: true } },
    ],
    violations: [],
  };

  describe('submit', () => {
    it('submit thiếu attendees -> 400', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue(scheduleMock);
      prisma.inspection.findUnique.mockResolvedValue({
        ...inspectionMock, attendees: [],
      });
      await expect(submitService.submit(inspectorAssigned, 'sch-1', '1.2.3.4'))
        .rejects.toThrow(BadRequestException);
    });

    it('submit thiếu tiêu chí bắt buộc -> 400', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue(scheduleMock);
      prisma.inspection.findUnique.mockResolvedValue({
        ...inspectionMock, attendees: ['A'], items: [],
      });
      prisma.inspectionCriteria.findMany.mockResolvedValue([
        { id: 'c1', isMandatory: true, facilityTypeId: null },
      ]);
      await expect(submitService.submit(inspectorAssigned, 'sch-1', '1.2.3.4'))
        .rejects.toThrow(BadRequestException);
    });

    it('submit có FAIL và remediationDeadline quá khứ -> 400', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue(scheduleMock);
      prisma.inspection.findUnique.mockResolvedValue({
        ...inspectionMock, attendees: ['A'], remediationDeadline: '2026-01-01',
        items: [{ criteriaId: 'c1', result: 'FAIL', criteria: { id: 'c1', isMandatory: true } }],
      });
      prisma.inspectionCriteria.findMany.mockResolvedValue([
        { id: 'c1', isMandatory: true, facilityTypeId: null },
      ]);
      await expect(submitService.submit(inspectorAssigned, 'sch-1', '1.2.3.4'))
        .rejects.toThrow(BadRequestException);
    });

    it('submit thành công set SUBMITTED, score, result', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue(scheduleMock);
      prisma.inspection.findUnique.mockResolvedValue({
        ...inspectionMock, attendees: ['A'], remediationDeadline: '2026-12-20',
        finishedAt: null,
        items: [{
          criteriaId: 'c1', result: 'PASS',
          criteria: { id: 'c1', weight: 10, isMandatory: true },
        }],
      });
      prisma.inspectionCriteria.findMany.mockResolvedValue([
        { id: 'c1', weight: 10, isMandatory: true },
      ]);
      prisma.inspection.update.mockResolvedValue({
        ...inspectionMock, status: 'SUBMITTED', score: 100, result: 'PASSED',
        submittedAt: new Date(), finishedAt: new Date(),
      });
      const res = await submitService.submit(inspectorAssigned, 'sch-1', '1.2.3.4');
      expect(res.status).toBe('SUBMITTED');
      expect(res.score).toBe(100);
      expect(res.result).toBe('PASSED');
      expect(auditService.createLog).toHaveBeenCalledWith(
        expect.objectContaining({ ipAddress: '1.2.3.4' }),
      );
    });

    it('biên bản không tồn tại -> 404', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue(scheduleMock);
      prisma.inspection.findUnique.mockResolvedValue(null);
      await expect(submitService.submit(inspectorAssigned, 'sch-1', '1.2.3.4'))
        .rejects.toThrow(NotFoundException);
    });

    it('trạng thái khác DRAFT/REJECTED -> 400', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue(scheduleMock);
      prisma.inspection.findUnique.mockResolvedValue({
        ...inspectionMock, status: 'APPROVED',
      });
      await expect(submitService.submit(inspectorAssigned, 'sch-1', '1.2.3.4'))
        .rejects.toThrow(BadRequestException);
    });
  });
});
