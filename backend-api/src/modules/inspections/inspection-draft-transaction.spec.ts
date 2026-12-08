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
  };
  inspectionItem: { deleteMany: jest.Mock; createMany: jest.Mock };
  inspectionCriteria: { findMany: jest.Mock };
}

describe('InspectionDraftService - transaction error', () => {
  let draftService: InspectionDraftService;
  let prisma: MockPrisma;
  let auditService: { createLog: jest.Mock };

  const inspectorUser: AuthenticatedUser = {
    id: 'i1', role: RoleCode.INSPECTOR, areaCode: 'Quận 1',
    email: 'i@b.vn', fullName: 'Inspector',
  };

  beforeEach(() => {
    prisma = {
      $transaction: jest.fn().mockImplementation(async (fn: any) => {
        throw new Error('DB error');
      }),
      inspectionSchedule: { findUnique: jest.fn(), update: jest.fn() },
      inspection: { findUnique: jest.fn(), upsert: jest.fn(), update: jest.fn() },
      inspectionItem: { deleteMany: jest.fn(), createMany: jest.fn() },
      inspectionCriteria: { findMany: jest.fn() },
    } as any;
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

  it('saveDraft: transaction ném lỗi thì createLog KHÔNG được gọi', async () => {
    prisma.inspectionSchedule.findUnique.mockResolvedValue(scheduleMock);
    prisma.inspection.findUnique.mockResolvedValue(null);
    await expect(
      draftService.saveDraft(inspectorUser, 'sch-1', {
        attendees: [], items: [],
      }, '1.2.3.4'),
    ).rejects.toThrow('DB error');
    expect(auditService.createLog).not.toHaveBeenCalled();
  });
});
