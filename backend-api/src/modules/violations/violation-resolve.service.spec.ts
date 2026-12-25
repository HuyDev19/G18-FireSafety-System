import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RiskService } from '../facilities/risk.service';
import { ViolationResolveService } from './violation-resolve.service';

const user = (role: RoleCode, id: string, areaCode: string | null = null): AuthenticatedUser => ({
  id,
  role,
  areaCode,
  email: `${id}@x.vn`,
  fullName: id,
});

describe('ViolationResolveService', () => {
  let service: ViolationResolveService;
  let tx: {
    violation: { updateMany: jest.Mock; findUniqueOrThrow: jest.Mock };
  };
  let prisma: {
    violation: {
      findUnique: jest.Mock;
      updateMany: jest.Mock;
      findUniqueOrThrow: jest.Mock;
    };
    $transaction: jest.Mock;
  };
  let risk: { recalculateFacilityRisk: jest.Mock };
  let audit: { createLog: jest.Mock };

  const inspector = user(RoleCode.INSPECTOR, 'i1', 'Quận 1');
  const owner = user(RoleCode.OWNER, 'o1');

  const violation = (status = 'FIXING', district = 'Quận 1') => ({
    id: 'v1',
    facilityId: 'f1',
    inspectionId: 'ins-1',
    status,
    facility: { id: 'f1', district, ownerUserId: 'o1', riskScore: 66 },
  });

  beforeEach(() => {
    tx = {
      violation: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 'v1', status: 'RESOLVED' }),
      },
    };
    prisma = {
      violation: {
        findUnique: jest.fn().mockResolvedValue(violation()),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 'v1', status: 'OPEN' }),
      },
      $transaction: jest.fn().mockImplementation(async (fn: (t: typeof tx) => unknown) => fn(tx)),
    };
    risk = {
      recalculateFacilityRisk: jest.fn().mockResolvedValue({
        appliedScore: 58,
        appliedRiskLevel: 'MEDIUM',
        overriddenPreserved: false,
      }),
    };
    audit = { createLog: jest.fn().mockResolvedValue(null) };
    service = new ViolationResolveService(
      prisma as unknown as PrismaService,
      audit as unknown as AuditService,
      risk as unknown as RiskService,
    );
  });

  it('OWNER -> 403', async () => {
    await expect(
      service.verifyResolve(owner, 'v1', { decision: 'APPROVED' }),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.violation.findUnique).not.toHaveBeenCalled();
  });

  it('REJECTED không có reviewNote -> 400 và không chạm DB', async () => {
    await expect(
      service.verifyResolve(inspector, 'v1', { decision: 'REJECTED', reviewNote: '   ' }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.violation.findUnique).not.toHaveBeenCalled();
    expect(prisma.violation.updateMany).not.toHaveBeenCalled();
  });

  it('APPROVED -> RESOLVED, tính lại rủi ro 66 -> 58 trong cùng tx', async () => {
    const res = await service.verifyResolve(
      inspector,
      'v1',
      { decision: 'APPROVED', reviewNote: 'Đạt' },
      '2.2.2.2',
    );
    expect(tx.violation.updateMany).toHaveBeenCalledWith({
      where: { id: 'v1', status: 'FIXING' },
      data: expect.objectContaining({ status: 'RESOLVED', resolutionNote: 'Đạt' }),
    });
    expect(risk.recalculateFacilityRisk).toHaveBeenCalledWith(
      'f1',
      expect.objectContaining({
        tx,
        triggerEvent: 'VIOLATION_RESOLVED',
        performedByUserId: 'i1',
        inspectionId: 'ins-1',
      }),
    );
    expect(res.risk).toEqual({
      scoreBefore: 66,
      scoreAfter: 58,
      riskLevel: 'MEDIUM',
      overriddenPreserved: false,
    });
    expect(audit.createLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'VERIFY_RESOLVE_VIOLATION',
        ipAddress: '2.2.2.2',
      }),
    );
  });

  it('duyệt lần 2 (count 0) -> 400, không tính lại rủi ro', async () => {
    tx.violation.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      service.verifyResolve(inspector, 'v1', { decision: 'APPROVED' }),
    ).rejects.toThrow(BadRequestException);
    expect(risk.recalculateFacilityRisk).not.toHaveBeenCalled();
    expect(audit.createLog).not.toHaveBeenCalled();
  });

  it('không phải FIXING -> 400', async () => {
    prisma.violation.findUnique.mockResolvedValue(violation('OPEN'));
    await expect(
      service.verifyResolve(inspector, 'v1', { decision: 'APPROVED' }),
    ).rejects.toThrow('Chỉ nghiệm thu vi phạm đang ở trạng thái FIXING');
  });

  it('INSPECTOR ngoài địa bàn -> 403', async () => {
    prisma.violation.findUnique.mockResolvedValue(violation('FIXING', 'Quận 3'));
    await expect(
      service.verifyResolve(inspector, 'v1', { decision: 'APPROVED' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('REJECTED -> OPEN, không tính lại rủi ro, có audit', async () => {
    const res = await service.verifyResolve(
      inspector,
      'v1',
      { decision: 'REJECTED', reviewNote: ' Ảnh mờ ' },
    );
    expect(prisma.violation.updateMany).toHaveBeenCalledWith({
      where: { id: 'v1', status: 'FIXING' },
      data: { status: 'OPEN', resolvedAt: null, resolutionNote: 'Ảnh mờ' },
    });
    expect(risk.recalculateFacilityRisk).not.toHaveBeenCalled();
    expect(res.risk).toBeNull();
    expect(audit.createLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'REJECT_VIOLATION_RESOLUTION' }),
    );
  });

  it.each([
    ['MINOR', 'Nghiệm thu đạt khắc phục vi phạm PCCC (mức nhẹ)'],
    ['MAJOR', 'Nghiệm thu đạt khắc phục vi phạm PCCC (mức nghiêm trọng)'],
    ['CRITICAL', 'Nghiệm thu đạt khắc phục vi phạm PCCC (mức đặc biệt nghiêm trọng)'],
  ])('APPROVED mức %s -> reason dễ đọc, không chứa UUID, giữ UUID trong AuditLog', async (
    severity,
    expectedReason,
  ) => {
    const violationUuid = '11111111-2222-4333-8444-555555555555';
    prisma.violation.findUnique.mockResolvedValue({
      ...violation('FIXING'),
      id: violationUuid,
      severity,
    });
    tx.violation.findUniqueOrThrow.mockResolvedValue({ id: violationUuid, status: 'RESOLVED' });

    await service.verifyResolve(inspector, violationUuid, { decision: 'APPROVED' });

    const opts = risk.recalculateFacilityRisk.mock.calls[0][1] as { reason: string };
    expect(opts.reason).toBe(expectedReason);
    expect(opts.reason).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/i);
    expect(opts.reason.length).toBeLessThan(200);
    expect(audit.createLog).toHaveBeenCalledWith(
      expect.objectContaining({ entityId: violationUuid }),
    );
  });

  it('APPROVED khi không có severity -> bỏ phần mức độ, không chứa UUID', async () => {
    const violationUuid = '22222222-3333-4444-8555-666666666666';
    prisma.violation.findUnique.mockResolvedValue({
      ...violation('FIXING'),
      id: violationUuid,
    });
    tx.violation.findUniqueOrThrow.mockResolvedValue({ id: violationUuid, status: 'RESOLVED' });

    await service.verifyResolve(inspector, violationUuid, { decision: 'APPROVED' });

    const opts = risk.recalculateFacilityRisk.mock.calls[0][1] as { reason: string };
    expect(opts.reason).toBe('Nghiệm thu đạt khắc phục vi phạm PCCC');
    expect(opts.reason).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/i);
  });
});
