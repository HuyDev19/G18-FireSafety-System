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

describe('InspectionsListService (GET /api/inspections)', () => {
  const facilityId = '11111111-1111-4111-8111-111111111111';
  const adminUser: AuthenticatedUser = {
    id: 'a1',
    role: RoleCode.ADMIN,
    areaCode: null,
    email: 'admin@pccc.gov.vn',
    fullName: 'Quản trị viên',
  };
  const leaderQ1: AuthenticatedUser = {
    id: 'l1',
    role: RoleCode.LEADER,
    areaCode: 'Quận 1',
    email: 'leader.q1@pccc.gov.vn',
    fullName: 'Lãnh đạo Quận 1',
  };
  const inspectorUser: AuthenticatedUser = {
    id: 'i1',
    role: RoleCode.INSPECTOR,
    areaCode: 'Quận 1',
    email: 'canbo@pccc.gov.vn',
    fullName: 'Cán bộ Quận 1',
  };
  const ownerUser: AuthenticatedUser = {
    id: 'o1',
    role: RoleCode.OWNER,
    areaCode: null,
    email: 'chucoso@duytan.com',
    fullName: 'Chủ cơ sở A',
  };
  const ownerOther: AuthenticatedUser = {
    id: 'o2',
    role: RoleCode.OWNER,
    areaCode: null,
    email: 'chucoso@rexsaigon.vn',
    fullName: 'Chủ cơ sở B',
  };

  const activeFacility = {
    id: facilityId,
    district: 'Quận 1',
    ownerUserId: 'o1',
    deletedAt: null,
  };

  const sampleRow = {
    id: 'ins-1',
    scheduleId: 'sch-1',
    facilityId,
    status: 'APPROVED',
    result: 'PASSED',
    startedAt: new Date('2026-12-20T08:00:00.000Z'),
    finishedAt: new Date('2026-12-20T09:30:00.000Z'),
    approvedAt: new Date('2026-12-21T10:00:00.000Z'),
    createdAt: new Date('2026-12-20T08:00:00.000Z'),
    inspector: { id: 'i1', fullName: 'Cán bộ Quận 1' },
  };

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

  it('OWNER đúng cơ sở -> chỉ query status APPROVED', async () => {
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
    expect(res.data).toHaveLength(1);
    expect(res.meta).toEqual({ page: 1, limit: 20, total: 1, totalPages: 1 });
  });

  it('OWNER truyền status=DRAFT -> vẫn bị ép APPROVED', async () => {
    await service.findByFacility(ownerUser, {
      facilityId,
      status: 'DRAFT',
    });

    expect(prisma.inspection.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { facilityId, status: 'APPROVED' },
      }),
    );
    expect(prisma.inspection.count).toHaveBeenCalledWith({
      where: { facilityId, status: 'APPROVED' },
    });
  });

  it('OWNER xem cơ sở của người khác -> 403 Forbidden', async () => {
    await expect(
      service.findByFacility(ownerOther, { facilityId }),
    ).rejects.toThrow(
      new ForbiddenException('Chủ cơ sở chỉ được xem biên bản của chính mình'),
    );
    expect(prisma.inspection.findMany).not.toHaveBeenCalled();
    expect(prisma.inspection.count).not.toHaveBeenCalled();
  });

  it('cơ sở không tồn tại hoặc đã xóa mềm -> 404 cho mọi vai trò', async () => {
    const users = [adminUser, leaderQ1, inspectorUser, ownerUser];

    prisma.facility.findUnique.mockResolvedValue(null);
    for (const user of users) {
      await expect(
        service.findByFacility(user, { facilityId }),
      ).rejects.toThrow(new NotFoundException('Không tìm thấy cơ sở'));
    }

    prisma.facility.findUnique.mockResolvedValue({
      ...activeFacility,
      deletedAt: new Date('2026-12-22T00:00:00.000Z'),
    });
    for (const user of users) {
      await expect(
        service.findByFacility(user, { facilityId }),
      ).rejects.toThrow(new NotFoundException('Không tìm thấy cơ sở'));
    }

    expect(prisma.inspection.findMany).not.toHaveBeenCalled();
  });

  it('LEADER ngoài địa bàn -> 403; LEADER trong địa bàn -> OK', async () => {
    prisma.facility.findUnique.mockResolvedValue({
      ...activeFacility,
      district: 'Quận 7',
    });
    await expect(
      service.findByFacility(leaderQ1, { facilityId }),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.inspection.findMany).not.toHaveBeenCalled();

    prisma.facility.findUnique.mockResolvedValue(activeFacility);
    const res = await service.findByFacility(leaderQ1, {
      facilityId,
      status: 'SUBMITTED',
    });
    expect(res.data).toHaveLength(1);
    expect(prisma.inspection.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { facilityId, status: 'SUBMITTED' },
      }),
    );
  });

  it('INSPECTOR chỉ thấy biên bản của chính mình (where.inspectorId)', async () => {
    await service.findByFacility(inspectorUser, {
      facilityId,
      status: 'DRAFT',
    });

    expect(prisma.inspection.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { facilityId, inspectorId: 'i1', status: 'DRAFT' },
      }),
    );
  });

  it('ADMIN không bị giới hạn vai trò và lọc status tùy chọn', async () => {
    await service.findByFacility(adminUser, { facilityId });
    expect(prisma.inspection.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { facilityId } }),
    );
  });

  it('phân trang page=2, limit=5 -> skip=5, take=5 và meta đúng', async () => {
    prisma.inspection.count.mockResolvedValue(12);
    const res = await service.findByFacility(adminUser, {
      facilityId,
      page: 2,
      limit: 5,
    });

    expect(prisma.inspection.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 5,
        take: 5,
        orderBy: [{ approvedAt: 'desc' }, { createdAt: 'desc' }],
      }),
    );
    expect(res.meta).toEqual({ page: 2, limit: 5, total: 12, totalPages: 3 });
  });

  it('select và kết quả không chứa trường nội bộ hay nhạy cảm', async () => {
    const res = await service.findByFacility(ownerUser, { facilityId });

    const callArg = prisma.inspection.findMany.mock.calls[0][0] as {
      select: Record<string, unknown>;
      include?: unknown;
    };
    expect(callArg.include).toBeUndefined();
    expect('reviewNote' in callArg.select).toBe(false);
    expect('items' in callArg.select).toBe(false);
    expect('violations' in callArg.select).toBe(false);
    expect(callArg.select.inspector).toEqual({
      select: { id: true, fullName: true },
    });
    expect('reviewNote' in res.data[0]).toBe(false);
    expect('items' in res.data[0]).toBe(false);
  });

  it('GET /inspections gắn @Roles cho ADMIN, LEADER, INSPECTOR, OWNER', () => {
    const reflector = new Reflector();
    const roles = reflector.get<RoleCode[]>(
      ROLES_KEY,
      InspectionsController.prototype.findAll,
    );
    expect(roles).toEqual([
      RoleCode.ADMIN,
      RoleCode.LEADER,
      RoleCode.INSPECTOR,
      RoleCode.OWNER,
    ]);
  });
});
