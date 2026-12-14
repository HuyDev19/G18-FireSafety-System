import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { StorageService } from '../../common/storage/storage.service';
import { AuditService } from '../audit/audit.service';
import { RiskService } from '../facilities/risk.service';
import { IncidentsService } from './incidents.service';
import { ViolationEvidenceService } from './violation-evidence.service';
import { ViolationResolveService } from './violation-resolve.service';
import {
  assertViolationAccess,
  buildIncidentScope,
  buildViolationScope,
} from './violation-scope';
import { ViolationsService } from './violations.service';

const user = (
  role: RoleCode,
  id: string,
  areaCode: string | null = null,
): AuthenticatedUser => ({ id, role, areaCode, email: `${id}@x.vn`, fullName: id });

const facility = (over: Partial<Record<string, unknown>> = {}) => ({
  district: 'Quận 1',
  ownerUserId: 'o9',
  assignedInspectorId: null as string | null,
  deletedAt: null as Date | null,
  ...over,
});

const firstFilter = (where: { facility?: unknown }) =>
  (where.facility as { AND: unknown[] }).AND[0];

describe('violation-scope: phạm vi theo vai trò', () => {
  it.each([null, '', '   ', ','])(
    'INSPECTOR areaCode %p: chỉ cơ sở được phân công, KHÔNG bao giờ là {}',
    (areaCode) => {
      const inspector = user(RoleCode.INSPECTOR, 'i1', areaCode);
      const filter = firstFilter(buildViolationScope(inspector));
      expect(filter).toEqual({ assignedInspectorId: 'i1' });
      expect(filter).not.toEqual({});
      expect(() => assertViolationAccess(inspector, facility())).toThrow(
        ForbiddenException,
      );
    },
  );

  it('INSPECTOR được phân công vẫn truy cập được cơ sở ngoài địa bàn', () => {
    const inspector = user(RoleCode.INSPECTOR, 'i1', 'Quận 1');
    const target = facility({ district: 'Quận 7', assignedInspectorId: 'i1' });
    expect(() => assertViolationAccess(inspector, target)).not.toThrow();
  });

  it("INSPECTOR 'Quận 1' KHÔNG truy cập được 'Quận 10' (so khớp chính xác)", () => {
    const inspector = user(RoleCode.INSPECTOR, 'i1', 'Quận 1');
    expect(() => assertViolationAccess(inspector, facility({ district: 'Quận 10' }))).toThrow(
      ForbiddenException,
    );
    expect(() => assertViolationAccess(inspector, facility())).not.toThrow();
  });

  it("INSPECTOR 'ALL' xem toàn bộ", () => {
    const inspector = user(RoleCode.INSPECTOR, 'i1', 'ALL');
    expect(firstFilter(buildViolationScope(inspector))).toEqual({});
    const target = facility({ district: 'Quận 7' });
    expect(() => assertViolationAccess(inspector, target)).not.toThrow();
  });

  it('LEADER rỗng/ALL toàn thành phố; LEADER Quận 1 chỉ Quận 1', () => {
    for (const area of [null, 'ALL']) {
      const leader = user(RoleCode.LEADER, 'l1', area);
      expect(firstFilter(buildViolationScope(leader))).toEqual({});
      expect(() => assertViolationAccess(leader, facility({ district: 'Quận 7' }))).not.toThrow();
    }
    const leaderQ1 = user(RoleCode.LEADER, 'l2', 'Quận 1');
    expect(firstFilter(buildViolationScope(leaderQ1))).toEqual({
      district: { in: ['Quận 1'] },
    });
    expect(() => assertViolationAccess(leaderQ1, facility({ district: 'Quận 3' }))).toThrow(
      ForbiddenException,
    );
  });

  it('OWNER chỉ thấy cơ sở của mình; ownerUserId null -> 403', () => {
    const owner = user(RoleCode.OWNER, 'o1');
    expect(firstFilter(buildViolationScope(owner))).toEqual({ ownerUserId: 'o1' });
    expect(() => assertViolationAccess(owner, facility({ ownerUserId: 'o1' }))).not.toThrow();
    expect(() => assertViolationAccess(owner, facility({ ownerUserId: null }))).toThrow(
      ForbiddenException,
    );
    expect(() => assertViolationAccess(owner, facility({ ownerUserId: 'o2' }))).toThrow(
      ForbiddenException,
    );
  });

  it('mọi phạm vi (kể cả ADMIN) đều loại cơ sở đã xóa mềm', () => {
    const admin = user(RoleCode.ADMIN, 'a1');
    const scope = buildViolationScope(admin).facility as { AND: unknown[] };
    expect(scope.AND[1]).toEqual({ deletedAt: null });
    const incident = buildIncidentScope(admin).facility as { AND: unknown[] };
    expect(incident.AND[1]).toEqual({ deletedAt: null });
    expect(() =>
      assertViolationAccess(admin, facility({ deletedAt: new Date() })),
    ).toThrow(NotFoundException);
  });

  it('phạm vi sự cố của OWNER luôn rỗng', () => {
    expect(buildIncidentScope(user(RoleCode.OWNER, 'o1'))).toEqual({ id: { in: [] } });
  });

  it('truyền facilityId ngoài phạm vi: scope không bị ghi đè bởi filter', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const prisma = {
      violation: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        findMany,
        count: jest.fn().mockResolvedValue(0),
      },
    };
    const service = new ViolationsService(
      prisma as unknown as PrismaService,
      {} as StorageService,
    );
    const inspector = user(RoleCode.INSPECTOR, 'i1', null);
    await service.findAll(inspector, { facilityId: 'other-facility' });
    const where = findMany.mock.calls[0][0].where;
    expect(where.facilityId).toBe('other-facility');
    expect(firstFilter(where)).toEqual({ assignedInspectorId: 'i1' });
  });
});

describe('Cơ sở đã xóa mềm -> 404 ở mọi API', () => {
  const admin = user(RoleCode.ADMIN, 'a1');
  const owner = user(RoleCode.OWNER, 'o1');
  const deleted = facility({ ownerUserId: 'o1', deletedAt: new Date() });
  const violation = { id: 'v1', status: 'FIXING', facilityId: 'f1', facility: deleted };

  it('GET /violations/:id -> 404', async () => {
    const prisma = {
      violation: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        findUnique: jest.fn().mockResolvedValue({ ...violation, evidences: [] }),
      },
    };
    const service = new ViolationsService(
      prisma as unknown as PrismaService,
      {} as StorageService,
    );
    await expect(service.findOne(admin, 'v1')).rejects.toThrow(NotFoundException);
  });

  it('POST evidences -> 404 và không lưu tệp', async () => {
    const prisma = { violation: { findUnique: jest.fn().mockResolvedValue(violation) } };
    const storage = { uploadFile: jest.fn() };
    const service = new ViolationEvidenceService(
      prisma as unknown as PrismaService,
      storage as unknown as StorageService,
      {} as AuditService,
    );
    await expect(
      service.uploadEvidence(owner, 'v1', {} as Express.Multer.File, {}),
    ).rejects.toThrow(NotFoundException);
    expect(storage.uploadFile).not.toHaveBeenCalled();
  });

  it('POST verify-resolve -> 404 và không mở transaction', async () => {
    const prisma = {
      violation: { findUnique: jest.fn().mockResolvedValue(violation) },
      $transaction: jest.fn(),
    };
    const service = new ViolationResolveService(
      prisma as unknown as PrismaService,
      {} as AuditService,
      {} as RiskService,
    );
    await expect(service.verifyResolve(admin, 'v1', { decision: 'APPROVED' })).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('POST incidents -> 404 (truy vấn cơ sở luôn lọc deletedAt: null)', async () => {
    const findFirst = jest.fn().mockResolvedValue(null);
    const prisma = { facility: { findFirst }, $transaction: jest.fn() };
    const service = new IncidentsService(
      prisma as unknown as PrismaService,
      {} as AuditService,
      {} as RiskService,
    );
    const dto = { facilityId: 'f1', description: 'Sự cố' };
    await expect(service.create(admin, dto)).rejects.toThrow(NotFoundException);
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'f1', deletedAt: null } }),
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('POST incidents -> 404 dù truy vấn trả cơ sở đã xóa', async () => {
    const prisma = {
      facility: { findFirst: jest.fn().mockResolvedValue({ ...deleted, riskScore: 1 }) },
      $transaction: jest.fn(),
    };
    const service = new IncidentsService(
      prisma as unknown as PrismaService,
      {} as AuditService,
      {} as RiskService,
    );
    const dto = { facilityId: 'f1', description: 'Sự cố' };
    await expect(service.create(admin, dto)).rejects.toThrow(NotFoundException);
  });
});
