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

const inspectorUser: AuthenticatedUser = {
  id: 'insp-1',
  role: RoleCode.INSPECTOR,
  areaCode: 'Quận 1',
  email: 'canbo@pccc.gov.vn',
  fullName: 'Cán bộ Q1',
};

const activeSchedule = {
  id: 'sch-1',
  facilityId: 'fac-1',
  inspectorId: 'insp-1',
  status: 'IN_PROGRESS',
  facility: { id: 'fac-1', facilityTypeId: null },
};

const criteriaDefs = [
  { id: 'c1', weight: 10, isMandatory: true },
  { id: 'c2', weight: 20, isMandatory: false },
];

describe('InspectionSubmitService - các ca biên khi nộp biên bản PC03', () => {
  let service: InspectionSubmitService;
  let prisma: MockPrisma;
  let auditService: { createLog: jest.Mock };

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-20T08:00:00.000Z'));

    prisma = {
      inspectionSchedule: { findUnique: jest.fn().mockResolvedValue(activeSchedule) },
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

  function setupCriteria(mandatoryIds: string[] = ['c1']) {
    prisma.inspectionCriteria.findMany
      .mockResolvedValueOnce(mandatoryIds.map((id) => ({ id })))
      .mockResolvedValueOnce(criteriaDefs);
  }

  it('có tiêu chí FAIL nhưng remediationDeadline = null -> 400', async () => {
    prisma.inspection.findUnique.mockResolvedValue({
      id: 'ins-1',
      status: 'DRAFT',
      score: 100,
      attendees: ['Cán bộ A'],
      remediationDeadline: null,
      finishedAt: null,
      items: [
        { criteriaId: 'c1', result: 'FAIL', note: 'Thiếu bình chữa cháy' },
        { criteriaId: 'c2', result: 'PASS', note: null },
      ],
    });
    setupCriteria(['c1']);

    await expect(service.submit(inspectorUser, 'sch-1')).rejects.toThrow(
      'Có tiêu chí không đáp ứng, bắt buộc nhập hạn khắc phục',
    );
    expect(prisma.inspection.update).not.toHaveBeenCalled();
    expect(auditService.createLog).not.toHaveBeenCalled();
  });

  it('có tiêu chí FAIL với hạn khắc phục đúng bằng hôm nay -> 400', async () => {
    for (const deadline of ['2026-12-20', '2026-12-20T08:00:00.000Z']) {
      prisma.inspection.findUnique.mockResolvedValue({
        id: 'ins-1',
        status: 'DRAFT',
        score: 100,
        attendees: ['Cán bộ A'],
        remediationDeadline: new Date(deadline),
        finishedAt: null,
        items: [{ criteriaId: 'c1', result: 'FAIL', note: null }],
      });
      prisma.inspectionCriteria.findMany.mockResolvedValueOnce([{ id: 'c1' }]);

      await expect(service.submit(inspectorUser, 'sch-1')).rejects.toThrow(
        'Hạn khắc phục phải từ ngày kế tiếp trở lên (theo giờ Việt Nam)',
      );
    }
    expect(prisma.inspection.update).not.toHaveBeenCalled();
  });

  it('FAIL tiêu chí bắt buộc -> nộp thành công với kết quả FAILED', async () => {
    prisma.inspection.findUnique.mockResolvedValue({
      id: 'ins-1',
      status: 'DRAFT',
      score: 100,
      attendees: ['Cán bộ A'],
      remediationDeadline: new Date('2026-12-30T00:00:00.000Z'),
      finishedAt: null,
      items: [
        { criteriaId: 'c1', result: 'FAIL', note: 'Không đạt lối thoát nạn' },
        { criteriaId: 'c2', result: 'PASS', note: null },
      ],
    });
    setupCriteria(['c1']);
    prisma.inspection.update.mockImplementation(
      async (args: { data: { score: number; result: string; status: string } }) => ({
        id: 'ins-1',
        ...args.data,
        submittedAt: new Date(),
      }),
    );

    const updated = await service.submit(inspectorUser, 'sch-1', '127.0.0.1');
    expect(updated.status).toBe('SUBMITTED');
    expect(updated.result).toBe('FAILED');
    expect(updated.score).toBe(66.7);
    expect(auditService.createLog).toHaveBeenCalledTimes(1);
  });

  it('chỉ FAIL tiêu chí không bắt buộc -> nộp thành công với kết quả CONDITIONAL', async () => {
    prisma.inspection.findUnique.mockResolvedValue({
      id: 'ins-1',
      status: 'DRAFT',
      score: 100,
      attendees: ['Cán bộ A'],
      remediationDeadline: new Date('2026-12-30T00:00:00.000Z'),
      finishedAt: null,
      items: [
        { criteriaId: 'c1', result: 'PASS', note: null },
        { criteriaId: 'c2', result: 'FAIL', note: 'Biển báo mờ' },
      ],
    });
    setupCriteria(['c1']);
    prisma.inspection.update.mockImplementation(
      async (args: { data: { score: number; result: string; status: string } }) => ({
        id: 'ins-1',
        ...args.data,
        submittedAt: new Date(),
      }),
    );

    const updated = await service.submit(inspectorUser, 'sch-1');
    expect(updated.result).toBe('CONDITIONAL');
    expect(updated.score).toBe(33.3);
  });

  it('tất cả tiêu chí đều NA -> score 100, result PASSED (không chia cho 0)', async () => {
    prisma.inspection.findUnique.mockResolvedValue({
      id: 'ins-1',
      status: 'DRAFT',
      score: 0,
      attendees: ['Cán bộ A'],
      remediationDeadline: null,
      finishedAt: null,
      items: [
        { criteriaId: 'c1', result: 'NA', note: null },
        { criteriaId: 'c2', result: 'NA', note: null },
      ],
    });
    setupCriteria(['c1']);
    prisma.inspection.update.mockImplementation(
      async (args: { data: { score: number; result: string; status: string } }) => ({
        id: 'ins-1',
        ...args.data,
        submittedAt: new Date(),
      }),
    );

    const updated = await service.submit(inspectorUser, 'sch-1');
    expect(Number.isNaN(updated.score)).toBe(false);
    expect(updated.score).toBe(100);
    expect(updated.result).toBe('PASSED');
  });

  it('nộp lại biên bản từ trạng thái REJECTED -> SUBMITTED hợp lệ', async () => {
    prisma.inspection.findUnique.mockResolvedValue({
      id: 'ins-1',
      status: 'REJECTED',
      score: 50,
      attendees: ['Cán bộ A'],
      remediationDeadline: null,
      finishedAt: new Date('2026-12-19T10:00:00.000Z'),
      items: [
        { criteriaId: 'c1', result: 'PASS', note: null },
        { criteriaId: 'c2', result: 'PASS', note: null },
      ],
    });
    setupCriteria(['c1']);
    prisma.inspection.update.mockResolvedValue({
      id: 'ins-1',
      status: 'SUBMITTED',
      score: 100,
      result: 'PASSED',
      submittedAt: new Date(),
    });

    const updated = await service.submit(inspectorUser, 'sch-1', '10.0.0.2');
    expect(updated.status).toBe('SUBMITTED');
    expect(auditService.createLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'SUBMIT_INSPECTION',
        beforeData: { status: 'REJECTED', score: 50 },
      }),
    );
  });

  it.each(['SUBMITTED', 'APPROVED'])(
    'nộp khi biên bản đang ở trạng thái %s -> 400',
    async (lockedStatus) => {
      prisma.inspection.findUnique.mockResolvedValue({
        id: 'ins-1',
        status: lockedStatus,
        score: 100,
        attendees: ['Cán bộ A'],
        remediationDeadline: null,
        finishedAt: null,
        items: [{ criteriaId: 'c1', result: 'PASS', note: null }],
      });

      await expect(service.submit(inspectorUser, 'sch-1')).rejects.toThrow(BadRequestException);
      expect(prisma.inspection.update).not.toHaveBeenCalled();
      expect(auditService.createLog).not.toHaveBeenCalled();
    },
  );
});
