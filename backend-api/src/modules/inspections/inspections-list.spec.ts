import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  INSPECTION_LIST_SELECT,
  InspectionsListService,
} from './inspections-list.service';
import { InspectionsController } from './inspections.controller';

interface MockListPrisma {
  facility: { findUnique: jest.Mock };
  inspection: { findMany: jest.Mock; count: jest.Mock };
}

const mkUser = (
  id: string,
  role: RoleCode,
  areaCode: string | null = null,
): AuthenticatedUser => ({
  id,
  role,
  areaCode,
  email: `${id}@pccc.gov.vn`,
  fullName: id,
});

describe('InspectionsListService (GET /api/inspections)', () => {
  const facilityId = '11111111-1111-4111-8111-111111111111';
  const adminUser = mkUser('a1', RoleCode.ADMIN);
  const leaderQ1 = mkUser('l1', RoleCode.LEADER, 'Quận 1');
  const inspectorQ1 = mkUser('i1', RoleCode.INSPECTOR, 'Quận 1');
  const inspectorAll = mkUser('i-all', RoleCode.INSPECTOR, 'ALL');
  const ownerUser = mkUser('o1', RoleCode.OWNER);
  const ownerOther = mkUser('o2', RoleCode.OWNER);

  const activeFacility = {
    id: facilityId,
    district: 'Quận 1',
    ownerUserId: 'o1',
    assignedInspectorId: null as string | null,
    deletedAt: null as Date | null,
  };

  const sampleRow = {
    id: 'ins-1',
    scheduleId: 'sch-1',
    facilityId,
    status: 'APPROVED',
    result: 'PASSED',
    score: 95,
    remediationDeadline: new Date('2027-01-10T00:00:00.000Z'),
    pdfHash: 'abc123def456',
    startedAt: new Date('2026-12-20T08:00:00.000Z'),
    finishedAt: new Date('2026-12-20T09:30:00.000Z'),
    approvedAt: new Date('2026-12-21T10:00:00.000Z'),
    createdAt: new Date('2026-12-20T08:00:00.000Z'),
    inspector: { id: 'i2', fullName: 'Cán bộ khác' },
    approvedBy: { id: 'l1', fullName: 'Lãnh đạo Quận 1' },
  };

  const inspectorOr = (inspectorId: string) => [
    { inspectorId },
    { status: { in: ['SUBMITTED', 'APPROVED'] } },
  ];

  let prisma: MockListPrisma;
  let service: InspectionsListService;

  beforeEach(() => {
    prisma = {
      facility: { findUnique: jest.fn().mockResolvedValue(activeFacility) },
      inspection: {
        findMany: jest.fn().mockResolvedValue([sampleRow]),
        count: jest.fn().mockResolvedValue(1),
      },
    };
    service = new InspectionsListService(prisma as unknown as PrismaService);
  });

  it('OWNER đúng cơ sở -> ép APPROVED và nhận đủ 4 trường mới trong select', async () => {
    const res = await service.findByFacility(ownerUser, { facilityId });

    expect(prisma.inspection.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { facilityId, status: 'APPROVED' },
        select: INSPECTION_LIST_SELECT,
      }),
    );
    expect(prisma.inspection.count).toHaveBeenCalledWith({
      where: { facilityId, status: 'APPROVED' },
    });
    expect(res.data[0]).toMatchObject({
      score: 95,
      remediationDeadline: sampleRow.remediationDeadline,
      pdfHash: 'abc123def456',
      approvedBy: { id: 'l1', fullName: 'Lãnh đạo Quận 1' },
    });
    expect(res.meta).toEqual({ page: 1, limit: 20, total: 1, totalPages: 1 });
  });

  it('OWNER truyền status=DRAFT -> vẫn bị ép APPROVED', async () => {
    await service.findByFacility(ownerUser, { facilityId, status: 'DRAFT' });

    expect(prisma.inspection.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { facilityId, status: 'APPROVED' } }),
    );
    expect(prisma.inspection.count).toHaveBeenCalledWith({
      where: { facilityId, status: 'APPROVED' },
    });
  });

  it('OWNER xem cơ sở người khác -> 403 Forbidden', async () => {
    await expect(service.findByFacility(ownerOther, { facilityId })).rejects.toThrow(
      new ForbiddenException('Chủ cơ sở chỉ được xem biên bản của chính mình'),
    );
    expect(prisma.inspection.findMany).not.toHaveBeenCalled();
    expect(prisma.inspection.count).not.toHaveBeenCalled();
  });

  it('cơ sở không tồn tại hoặc xóa mềm -> 404 (trước 403 với mọi vai trò)', async () => {
    const users = [adminUser, leaderQ1, inspectorQ1, ownerUser];

    prisma.facility.findUnique.mockResolvedValue(null);
    for (const u of users) {
      await expect(service.findByFacility(u, { facilityId })).rejects.toThrow(
        new NotFoundException('Không tìm thấy cơ sở'),
      );
    }

    prisma.facility.findUnique.mockResolvedValue({
      ...activeFacility,
      district: 'Quận 7',
      assignedInspectorId: null,
      deletedAt: new Date('2026-12-22T00:00:00.000Z'),
    });
    for (const u of users) {
      await expect(service.findByFacility(u, { facilityId })).rejects.toThrow(
        new NotFoundException('Không tìm thấy cơ sở'),
      );
    }
    expect(prisma.inspection.findMany).not.toHaveBeenCalled();
  });

  it('LEADER ngoài địa bàn -> 403; LEADER trong địa bàn -> OK', async () => {
    prisma.facility.findUnique.mockResolvedValue({ ...activeFacility, district: 'Quận 7' });
    await expect(service.findByFacility(leaderQ1, { facilityId })).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.inspection.findMany).not.toHaveBeenCalled();

    prisma.facility.findUnique.mockResolvedValue(activeFacility);
    const res = await service.findByFacility(leaderQ1, { facilityId, status: 'SUBMITTED' });
    expect(res.data).toHaveLength(1);
    expect(prisma.inspection.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { facilityId, status: 'SUBMITTED' } }),
    );
  });

  it('INSPECTOR Q1 xem cơ sở Q1 (biên bản cán bộ khác) -> 200, where có OR ẩn nháp', async () => {
    const res = await service.findByFacility(inspectorQ1, { facilityId });

    expect(res.data).toHaveLength(1);
    expect(prisma.inspection.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { facilityId, OR: inspectorOr('i1') } }),
    );
  });

  it('INSPECTOR Q1 xem cơ sở Q7 (assignedInspectorId null) -> 403, không query', async () => {
    prisma.facility.findUnique.mockResolvedValue({
      ...activeFacility,
      district: 'Quận 7',
      assignedInspectorId: null,
    });

    await expect(service.findByFacility(inspectorQ1, { facilityId })).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.inspection.findMany).not.toHaveBeenCalled();
    expect(prisma.inspection.count).not.toHaveBeenCalled();
  });

  it('INSPECTOR Q1 xem cơ sở Q7 nhưng được phân công trực tiếp -> 200', async () => {
    prisma.facility.findUnique.mockResolvedValue({
      ...activeFacility,
      district: 'Quận 7',
      assignedInspectorId: 'i1',
    });

    const res = await service.findByFacility(inspectorQ1, { facilityId });

    expect(res.data).toHaveLength(1);
    expect(prisma.inspection.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { facilityId, OR: inspectorOr('i1') } }),
    );
  });

  it('INSPECTOR có areaCode ALL xem cơ sở bất kỳ -> 200', async () => {
    prisma.facility.findUnique.mockResolvedValue({
      ...activeFacility,
      district: 'Quận 7',
      assignedInspectorId: null,
    });

    const res = await service.findByFacility(inspectorAll, { facilityId });

    expect(res.data).toHaveLength(1);
    expect(prisma.inspection.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { facilityId, OR: inspectorOr('i-all') } }),
    );
  });

  it('INSPECTOR truyền status=DRAFT -> where giữ cả OR và status DRAFT', async () => {
    await service.findByFacility(inspectorQ1, { facilityId, status: 'DRAFT' });

    expect(prisma.inspection.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { facilityId, OR: inspectorOr('i1'), status: 'DRAFT' },
      }),
    );
  });

  it('ADMIN không bị giới hạn vai trò và hỗ trợ lọc status', async () => {
    await service.findByFacility(adminUser, { facilityId });
    expect(prisma.inspection.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { facilityId } }),
    );
  });

  it('phân trang page=2, limit=5 -> skip=5, take=5 và meta đúng', async () => {
    prisma.inspection.count.mockResolvedValue(12);
    const res = await service.findByFacility(adminUser, { facilityId, page: 2, limit: 5 });

    expect(prisma.inspection.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 5,
        take: 5,
        orderBy: [{ approvedAt: 'desc' }, { createdAt: 'desc' }],
      }),
    );
    expect(res.meta).toEqual({ page: 2, limit: 5, total: 12, totalPages: 3 });
  });

  it('select có 4 trường mới và vẫn ẩn reviewNote, items, violations, email/phone', async () => {
    const res = await service.findByFacility(ownerUser, { facilityId });
    const callArg = prisma.inspection.findMany.mock.calls[0][0] as {
      select: Record<string, unknown>;
      include?: unknown;
    };

    expect(callArg.include).toBeUndefined();
    expect(callArg.select.score).toBe(true);
    expect(callArg.select.remediationDeadline).toBe(true);
    expect(callArg.select.pdfHash).toBe(true);
    expect(callArg.select.approvedBy).toEqual({ select: { id: true, fullName: true } });
    expect(callArg.select.inspector).toEqual({ select: { id: true, fullName: true } });
    expect('reviewNote' in callArg.select).toBe(false);
    expect('items' in callArg.select).toBe(false);
    expect('violations' in callArg.select).toBe(false);
    expect('reviewNote' in res.data[0]).toBe(false);
    expect('items' in res.data[0]).toBe(false);
  });

  it('GET /inspections gắn @Roles cho ADMIN, LEADER, INSPECTOR, OWNER', () => {
    const reflector = new Reflector();
    const roles = reflector.get<RoleCode[]>(ROLES_KEY, InspectionsController.prototype.findAll);
    expect(roles).toEqual([RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR, RoleCode.OWNER]);
  });
});
