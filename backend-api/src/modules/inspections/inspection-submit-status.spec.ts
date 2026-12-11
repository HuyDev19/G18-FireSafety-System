import { BadRequestException } from '@nestjs/common';
import { RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { InspectionSubmitService } from './inspection-submit.service';

interface MockPrisma {
  inspectionSchedule: { findUnique: jest.Mock };
  inspection: { findUnique: jest.Mock; update: jest.Mock };
  inspectionCriteria: { findMany: jest.Mock };
}

describe('InspectionSubmitService - lịch đã hoàn thành/hủy', () => {
  let submitService: InspectionSubmitService;
  let prisma: MockPrisma;
  let auditService: { createLog: jest.Mock };

  const inspectorUser: AuthenticatedUser = {
    id: 'i1', role: RoleCode.INSPECTOR, areaCode: 'Quận 1',
    email: 'i@b.vn', fullName: 'Inspector',
  };

  beforeEach(() => {
    prisma = {
      inspectionSchedule: { findUnique: jest.fn() },
      inspection: { findUnique: jest.fn(), update: jest.fn() },
      inspectionCriteria: { findMany: jest.fn() },
    } as any;
    auditService = { createLog: jest.fn().mockResolvedValue(null) };
    submitService = new InspectionSubmitService(
      prisma as unknown as PrismaService,
      auditService as unknown as AuditService,
    );
  });

  const scheduleMock = {
    id: 'sch-1', facilityId: 'fac-1', inspectorId: 'i1', status: 'COMPLETED',
    facility: { id: 'fac-1', facilityTypeId: null },
  };

  it('submit với lịch CANCELLED -> 400', async () => {
    prisma.inspectionSchedule.findUnique.mockResolvedValue({
      ...scheduleMock, status: 'CANCELLED',
    });
    await expect(
      submitService.submit(inspectorUser, 'sch-1', '1.2.3.4'),
    ).rejects.toThrow(
      'Không thể nộp biên bản của lịch đã hoàn thành hoặc đã hủy',
    );
  });

  it('submit với lịch COMPLETED -> 400', async () => {
    prisma.inspectionSchedule.findUnique.mockResolvedValue(scheduleMock);
    await expect(
      submitService.submit(inspectorUser, 'sch-1', '1.2.3.4'),
    ).rejects.toThrow(
      'Không thể nộp biên bản của lịch đã hoàn thành hoặc đã hủy',
    );
  });
});
