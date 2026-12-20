import { BadRequestException } from '@nestjs/common';
import { RiskLevelCode, RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RiskService } from '../facilities/risk.service';
import { InspectionApprovalService } from './inspection-approval.service';

interface MockTx {
  inspection: { updateMany: jest.Mock; update: jest.Mock; findUnique: jest.Mock };
  inspectionSchedule: { update: jest.Mock };
  facility: { update: jest.Mock };
  violation: { findFirst: jest.Mock; create: jest.Mock };
  riskScoreHistory: { updateMany: jest.Mock };
}

interface MockPrisma {
  $transaction: jest.Mock;
  inspection: { findUnique: jest.Mock; updateMany: jest.Mock; update: jest.Mock };
  inspectionSchedule: { update: jest.Mock };
}

interface ItemFixture {
  criteriaId: string;
  result: 'PASS' | 'FAIL' | 'NA';
  note: string | null;
  imageUrls: string[];
  criteria: { content: string; isMandatory: boolean };
}

const adminUser: AuthenticatedUser = {
  id: 'admin-1',
  role: RoleCode.ADMIN,
  areaCode: null,
  email: 'admin@pccc.gov.vn',
  fullName: 'Quản trị viên',
};

function makeInspection(items: ItemFixture[]) {
  return {
    id: 'ins-1',
    scheduleId: 'sch-1',
    facilityId: 'fac-1',
    status: 'SUBMITTED',
    score: 80,
    conclusion: 'Cần khắc phục tồn tại',
    remediationDeadline: new Date('2026-12-30T00:00:00.000Z'),
    facility: { id: 'fac-1', district: 'Bình Tân', riskScore: 58 },
    items,
  };
}

describe('InspectionApprovalService - tự sinh vi phạm và nhánh REJECTED', () => {
  let service: InspectionApprovalService;
  let tx: MockTx;
  let prisma: MockPrisma;
  let riskService: { recalculateFacilityRisk: jest.Mock };
  let auditService: { createLog: jest.Mock };

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-20T09:00:00.000Z'));

    tx = {
      inspection: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn().mockResolvedValue({ id: 'ins-1' }),
        findUnique: jest.fn().mockResolvedValue({
          id: 'ins-1',
          status: 'APPROVED',
          pdfHash: 'a'.repeat(64),
        }),
      },
      inspectionSchedule: { update: jest.fn().mockResolvedValue({ id: 'sch-1' }) },
      facility: { update: jest.fn().mockResolvedValue({ id: 'fac-1' }) },
      violation: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(async (args: { data: Record<string, unknown> }) => ({
          id: `v-${Math.random()}`,
          ...args.data,
        })),
      },
      riskScoreHistory: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };

    prisma = {
      $transaction: jest.fn().mockImplementation(async (fn: (t: MockTx) => unknown) => fn(tx)),
      inspection: {
        findUnique: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn(),
      },
      inspectionSchedule: { update: jest.fn() },
    };

    riskService = {
      recalculateFacilityRisk: jest.fn().mockResolvedValue({
        appliedScore: 66,
        appliedRiskLevel: RiskLevelCode.HIGH,
        overriddenPreserved: false,
      }),
    };
    auditService = { createLog: jest.fn().mockResolvedValue(null) };

    service = new InspectionApprovalService(
      prisma as unknown as PrismaService,
      auditService as unknown as AuditService,
      riskService as unknown as RiskService,
    );
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('0 tiêu chí FAIL -> không gọi violation.create, vẫn khóa lịch và tính rủi ro', async () => {
    prisma.inspection.findUnique.mockResolvedValue(
      makeInspection([
        {
          criteriaId: 'c1',
          result: 'PASS',
          note: null,
          imageUrls: [],
          criteria: { content: 'Lối thoát nạn', isMandatory: true },
        },
        {
          criteriaId: 'c2',
          result: 'NA',
          note: null,
          imageUrls: [],
          criteria: { content: 'Hệ thống chữa cháy tự động', isMandatory: false },
        },
      ]),
    );

    const res = await service.approve(adminUser, 'ins-1', { decision: 'APPROVED' });

    expect(tx.violation.create).not.toHaveBeenCalled();
    expect(res.violations).toEqual([]);
    expect(tx.inspectionSchedule.update).toHaveBeenCalledWith({
      where: { id: 'sch-1' },
      data: { status: 'COMPLETED' },
    });
    expect(riskService.recalculateFacilityRisk).toHaveBeenCalledTimes(1);
  });

  it('2 FAIL bắt buộc + 1 FAIL không bắt buộc -> 3 vi phạm (2 MAJOR, 1 MINOR)', async () => {
    prisma.inspection.findUnique.mockResolvedValue(
      makeInspection([
        {
          criteriaId: 'c1',
          result: 'FAIL',
          note: 'Thiếu 2 bình MFZ4',
          imageUrls: ['img/1.jpg'],
          criteria: { content: 'Trang bị bình chữa cháy', isMandatory: true },
        },
        {
          criteriaId: 'c2',
          result: 'FAIL',
          note: null,
          imageUrls: [],
          criteria: { content: 'Lối thoát hiểm thông thoáng', isMandatory: true },
        },
        {
          criteriaId: 'c3',
          result: 'FAIL',
          note: 'Biển báo bị bong tróc',
          imageUrls: ['img/3.jpg'],
          criteria: { content: 'Niêm yết nội quy PCCC', isMandatory: false },
        },
        {
          criteriaId: 'c4',
          result: 'PASS',
          note: null,
          imageUrls: [],
          criteria: { content: 'Hồ sơ quản lý PCCC', isMandatory: false },
        },
      ]),
    );

    const res = await service.approve(adminUser, 'ins-1', { decision: 'APPROVED' });

    expect(tx.violation.create).toHaveBeenCalledTimes(3);
    expect(res.violations).toHaveLength(3);
    expect(res.violations.map((v) => v.severity)).toEqual(['MAJOR', 'MAJOR', 'MINOR']);
    expect(res.violations[0].description).toBe('Trang bị bình chữa cháy – Thiếu 2 bình MFZ4');
    expect(res.violations[1].description).toBe('Lối thoát hiểm thông thoáng');
    expect(res.violations[2].description).toBe('Niêm yết nội quy PCCC – Biển báo bị bong tróc');
  });

  it('chống sinh trùng vi phạm khi biên bản đã có vi phạm tồn tại (idempotent)', async () => {
    prisma.inspection.findUnique.mockResolvedValue(
      makeInspection([
        {
          criteriaId: 'c1',
          result: 'FAIL',
          note: 'Hỏng đèn sự cố',
          imageUrls: [],
          criteria: { content: 'Đèn chiếu sáng sự cố', isMandatory: true },
        },
      ]),
    );
    tx.violation.findFirst.mockResolvedValue({ id: 'v-existing' });

    const res = await service.approve(adminUser, 'ins-1', { decision: 'APPROVED' });

    expect(tx.violation.findFirst).toHaveBeenCalledWith({
      where: { inspectionId: 'ins-1' },
      select: { id: true },
    });
    expect(tx.violation.create).not.toHaveBeenCalled();
    expect(res.violations).toEqual([]);
  });

  it('REJECTED: không pdfHash, không vi phạm, không COMPLETED, không tính rủi ro', async () => {
    prisma.inspection.findUnique
      .mockResolvedValueOnce(
        makeInspection([
          {
            criteriaId: 'c1',
            result: 'FAIL',
            note: 'Thiếu ảnh hiện trường',
            imageUrls: [],
            criteria: { content: 'Trang bị bình chữa cháy', isMandatory: true },
          },
        ]),
      )
      .mockResolvedValueOnce({
        id: 'ins-1',
        status: 'REJECTED',
        pdfHash: null,
        reviewNote: 'Bổ sung chữ ký đại diện cơ sở',
      });

    const res = await service.approve(
      adminUser,
      'ins-1',
      { decision: 'REJECTED', reviewNote: ' Bổ sung chữ ký đại diện cơ sở ' },
      '10.0.0.9',
    );

    expect(res.inspection?.status).toBe('REJECTED');
    expect(res.inspection?.pdfHash).toBeNull();
    expect(res.violations).toEqual([]);
    expect(res.risk).toBeNull();
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.inspection.update).not.toHaveBeenCalled();
    expect(prisma.inspectionSchedule.update).not.toHaveBeenCalled();
    expect(tx.violation.create).not.toHaveBeenCalled();
    expect(riskService.recalculateFacilityRisk).not.toHaveBeenCalled();
    expect(auditService.createLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'REJECT_INSPECTION',
        entityId: 'ins-1',
        ipAddress: '10.0.0.9',
      }),
    );
  });

  it('REJECTED khi updateMany.count = 0 -> 400 và không ghi audit', async () => {
    prisma.inspection.findUnique.mockResolvedValue(makeInspection([]));
    prisma.inspection.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.approve(adminUser, 'ins-1', {
        decision: 'REJECTED',
        reviewNote: 'Đã bị người khác xử lý trước',
      }),
    ).rejects.toThrow(BadRequestException);

    expect(auditService.createLog).not.toHaveBeenCalled();
  });
});
