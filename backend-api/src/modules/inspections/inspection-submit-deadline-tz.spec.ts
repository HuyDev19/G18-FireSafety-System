import { BadRequestException } from '@nestjs/common';
import { RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { InspectionSubmitService } from './inspection-submit.service';

const DEADLINE_MSG =
  'Hạn khắc phục phải từ ngày kế tiếp trở lên (theo giờ Việt Nam)';

interface MockSubmitPrisma {
  inspectionSchedule: { findUnique: jest.Mock };
  inspection: { findUnique: jest.Mock; update: jest.Mock };
  inspectionCriteria: { findMany: jest.Mock };
}

describe('InspectionSubmitService - hạn khắc phục theo giờ VN (BUG-QA-09)', () => {
  const inspectorUser: AuthenticatedUser = {
    id: 'insp-1',
    role: RoleCode.INSPECTOR,
    areaCode: 'Quận 1',
    email: 'canbo@pccc.gov.vn',
    fullName: 'Cán bộ Q1',
  };
  const scheduleRow = {
    id: 'sch-1',
    facilityId: 'fac-1',
    inspectorId: 'insp-1',
    status: 'IN_PROGRESS',
    facility: { id: 'fac-1', facilityTypeId: null, deletedAt: null },
  };

  let prisma: MockSubmitPrisma;
  let auditService: { createLog: jest.Mock };
  let service: InspectionSubmitService;

  beforeEach(() => {
    jest.useFakeTimers();
    prisma = {
      inspectionSchedule: { findUnique: jest.fn().mockResolvedValue(scheduleRow) },
      inspection: { findUnique: jest.fn(), update: jest.fn() },
      inspectionCriteria: { findMany: jest.fn() },
    };
    auditService = { createLog: jest.fn().mockResolvedValue(null) };
    service = new InspectionSubmitService(
      prisma as unknown as PrismaService,
      auditService as unknown as AuditService,
    );
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  function setupFailInspection(deadlineIso: string) {
    prisma.inspection.findUnique.mockResolvedValue({
      id: 'ins-1',
      scheduleId: 'sch-1',
      facilityId: 'fac-1',
      inspectorId: 'insp-1',
      status: 'DRAFT',
      score: 100,
      attendees: ['Cán bộ A'],
      remediationDeadline: new Date(deadlineIso),
      finishedAt: null,
      items: [{ criteriaId: 'c1', result: 'FAIL', note: 'Thiếu bình chữa cháy' }],
      violations: [],
    });
    prisma.inspectionCriteria.findMany
      .mockReset()
      .mockResolvedValueOnce([{ id: 'c1' }])
      .mockResolvedValueOnce([{ id: 'c1', weight: 10, isMandatory: true }]);
    prisma.inspection.update.mockResolvedValue({
      id: 'ins-1',
      status: 'SUBMITTED',
      score: 0,
      result: 'FAILED',
      submittedAt: new Date(),
    });
  }

  describe('now = 2026-12-26T10:00:00Z (17:00 ngày 26/12 giờ VN)', () => {
    beforeEach(() => {
      jest.setSystemTime(new Date('2026-12-26T10:00:00.000Z'));
    });

    it.each([
      ['23:00 cùng ngày VN', '2026-12-26T16:00:00.000Z'],
      ['23:59:59 cùng ngày VN', '2026-12-26T16:59:59.000Z'],
    ])('từ chối hạn %s (%s) -> 400', async (_, iso) => {
      setupFailInspection(iso);

      await expect(service.submit(inspectorUser, 'sch-1')).rejects.toThrow(
        new BadRequestException(DEADLINE_MSG),
      );
      expect(prisma.inspection.update).not.toHaveBeenCalled();
    });

    it.each([
      ['00:00 ngày 27/12 VN', '2026-12-26T17:00:00.000Z'],
      ['07:00 ngày 27/12 VN', '2026-12-27T00:00:00.000Z'],
    ])('chấp nhận hạn %s (%s)', async (_, iso) => {
      setupFailInspection(iso);

      const res = await service.submit(inspectorUser, 'sch-1');
      expect(res.status).toBe('SUBMITTED');
      expect(prisma.inspection.update).toHaveBeenCalledTimes(1);
    });
  });

  describe('now = 2026-12-26T18:00:00Z (01:00 ngày 27/12 giờ VN)', () => {
    beforeEach(() => {
      jest.setSystemTime(new Date('2026-12-26T18:00:00.000Z'));
    });

    it('hạn 2026-12-27T10:00:00Z (17:00 cùng ngày 27/12 VN) -> 400', async () => {
      setupFailInspection('2026-12-27T10:00:00.000Z');

      await expect(service.submit(inspectorUser, 'sch-1')).rejects.toThrow(
        new BadRequestException(DEADLINE_MSG),
      );
      expect(prisma.inspection.update).not.toHaveBeenCalled();
    });

    it('hạn 2026-12-27T17:00:00Z (00:00 ngày 28/12 VN) -> hợp lệ', async () => {
      setupFailInspection('2026-12-27T17:00:00.000Z');

      const res = await service.submit(inspectorUser, 'sch-1');
      expect(res.status).toBe('SUBMITTED');
      expect(prisma.inspection.update).toHaveBeenCalledTimes(1);
    });
  });
});
