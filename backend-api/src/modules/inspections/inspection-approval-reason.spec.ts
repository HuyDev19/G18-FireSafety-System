import { RiskLevelCode, RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RiskService } from '../facilities/risk.service';
import { InspectionApprovalService } from './inspection-approval.service';

const UUID_REGEX = /[0-9a-f]{8}-[0-9a-f]{4}/i;
const INSPECTION_UUID = 'a1b2c3d4-e5f6-4789-abcd-1234567890ab';

const adminUser: AuthenticatedUser = {
  id: 'admin-1',
  role: RoleCode.ADMIN,
  areaCode: null,
  email: 'admin@pccc.gov.vn',
  fullName: 'Quản trị viên',
};

interface ItemInput {
  criteriaId: string;
  result: 'PASS' | 'FAIL' | 'NA';
  note: string | null;
  imageUrls: string[];
  criteria: { content: string; isMandatory: boolean };
}

function makeInspection(result: string | null | undefined, items: ItemInput[]) {
  return {
    id: INSPECTION_UUID,
    scheduleId: 'sch-1',
    facilityId: 'fac-1',
    status: 'SUBMITTED',
    score: 80,
    result,
    conclusion: 'Kết luận kiểm tra',
    remediationDeadline: new Date('2026-12-30T00:00:00.000Z'),
    facility: { id: 'fac-1', district: 'Bình Tân', riskScore: 58 },
    items,
  };
}

describe('InspectionApprovalService - câu reason RiskScoreHistory không chứa UUID', () => {
  let service: InspectionApprovalService;
  let prisma: {
    $transaction: jest.Mock;
    inspection: { findUnique: jest.Mock };
  };
  let riskService: { recalculateFacilityRisk: jest.Mock };
  let auditService: { createLog: jest.Mock };

  beforeEach(() => {
    const tx = {
      inspection: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn().mockResolvedValue({ id: INSPECTION_UUID }),
        findUnique: jest.fn().mockResolvedValue({
          id: INSPECTION_UUID,
          status: 'APPROVED',
          pdfHash: 'a'.repeat(64),
        }),
      },
      inspectionSchedule: { update: jest.fn().mockResolvedValue({ id: 'sch-1' }) },
      facility: { update: jest.fn().mockResolvedValue({ id: 'fac-1' }) },
      violation: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(async (args: { data: Record<string, unknown> }) => ({
          id: 'v-1',
          ...args.data,
        })),
      },
      riskScoreHistory: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    prisma = {
      $transaction: jest.fn().mockImplementation(async (fn: (t: typeof tx) => unknown) => fn(tx)),
      inspection: { findUnique: jest.fn() },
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

  function getPassedReason(): string {
    const opts = riskService.recalculateFacilityRisk.mock.calls[0][1] as { reason: string };
    return opts.reason;
  }

  it('biên bản 0 tiêu chí FAIL (PASSED) -> reason tiếng Việt dễ đọc, không UUID', async () => {
    prisma.inspection.findUnique.mockResolvedValue(
      makeInspection('PASSED', [
        {
          criteriaId: 'c1', result: 'PASS', note: null, imageUrls: [],
          criteria: { content: 'Lối thoát nạn', isMandatory: true },
        },
      ]),
    );

    await service.approve(adminUser, INSPECTION_UUID, { decision: 'APPROVED' });

    const reason = getPassedReason();
    expect(reason).toBe('Duyệt biên bản kiểm tra PC03: kết quả Đạt, 0 tiêu chí không đạt');
    expect(reason).not.toMatch(UUID_REGEX);
    expect(reason.length).toBeLessThan(200);
    expect(auditService.createLog).toHaveBeenCalledWith(
      expect.objectContaining({ entityId: INSPECTION_UUID }),
    );
  });

  it('biên bản có nhiều tiêu chí FAIL (FAILED) -> nêu đúng số tiêu chí không đạt', async () => {
    prisma.inspection.findUnique.mockResolvedValue(
      makeInspection('FAILED', [
        {
          criteriaId: 'c1', result: 'FAIL', note: 'Thiếu bình', imageUrls: [],
          criteria: { content: 'Bình chữa cháy', isMandatory: true },
        },
        {
          criteriaId: 'c2', result: 'FAIL', note: null, imageUrls: [],
          criteria: { content: 'Lối thoát hiểm', isMandatory: true },
        },
        {
          criteriaId: 'c3', result: 'FAIL', note: null, imageUrls: [],
          criteria: { content: 'Nội quy PCCC', isMandatory: false },
        },
        {
          criteriaId: 'c4', result: 'PASS', note: null, imageUrls: [],
          criteria: { content: 'Hồ sơ PCCC', isMandatory: false },
        },
      ]),
    );

    await service.approve(adminUser, INSPECTION_UUID, { decision: 'APPROVED' });

    const reason = getPassedReason();
    expect(reason).toBe('Duyệt biên bản kiểm tra PC03: kết quả Không đạt, 3 tiêu chí không đạt');
    expect(reason).not.toMatch(UUID_REGEX);
    expect(reason.length).toBeLessThan(200);
  });

  it('biên bản CONDITIONAL (chỉ FAIL không bắt buộc) -> kết quả Đạt có điều kiện', async () => {
    prisma.inspection.findUnique.mockResolvedValue(
      makeInspection('CONDITIONAL', [
        {
          criteriaId: 'c1', result: 'FAIL', note: null, imageUrls: [],
          criteria: { content: 'Biển báo', isMandatory: false },
        },
      ]),
    );

    await service.approve(adminUser, INSPECTION_UUID, { decision: 'APPROVED' });

    const reason = getPassedReason();
    expect(reason).toBe(
      'Duyệt biên bản kiểm tra PC03: kết quả Đạt có điều kiện, 1 tiêu chí không đạt',
    );
    expect(reason).not.toMatch(UUID_REGEX);
  });

  it('suy luận kết quả từ items khi result bị thiếu và vẫn không chứa UUID', async () => {
    prisma.inspection.findUnique.mockResolvedValue(
      makeInspection(null, [
        {
          criteriaId: 'c1', result: 'FAIL', note: null, imageUrls: [],
          criteria: { content: 'Bình chữa cháy', isMandatory: true },
        },
      ]),
    );

    await service.approve(adminUser, INSPECTION_UUID, { decision: 'APPROVED' });

    const reason = getPassedReason();
    expect(reason).toBe('Duyệt biên bản kiểm tra PC03: kết quả Không đạt, 1 tiêu chí không đạt');
    expect(reason).not.toMatch(UUID_REGEX);
  });
});
