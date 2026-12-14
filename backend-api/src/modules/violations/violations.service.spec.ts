import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { StorageService } from '../../common/storage/storage.service';
import { ViolationsService } from './violations.service';

const user = (
  role: RoleCode,
  id: string,
  areaCode: string | null = null,
): AuthenticatedUser => ({
  id,
  role,
  areaCode,
  email: `${id}@x.vn`,
  fullName: id,
});

describe('ViolationsService', () => {
  let service: ViolationsService;
  let prisma: {
    violation: {
      updateMany: jest.Mock;
      findMany: jest.Mock;
      count: jest.Mock;
      findUnique: jest.Mock;
    };
  };
  let storage: { getPresignedUrl: jest.Mock };

  const admin = user(RoleCode.ADMIN, 'admin');
  const owner = user(RoleCode.OWNER, 'o1');
  const inspectorQ1 = user(RoleCode.INSPECTOR, 'i1', 'Quận 1');
  const leaderQ1 = user(RoleCode.LEADER, 'l1', 'Quận 1');
  const leaderAll = user(RoleCode.LEADER, 'l2', 'ALL');
  const now = new Date('2026-12-14T08:00:00.000Z');

  beforeEach(() => {
    prisma = {
      violation: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        findUnique: jest.fn(),
      },
    };
    storage = {
      getPresignedUrl: jest.fn().mockResolvedValue('http://signed/url'),
    };
    service = new ViolationsService(
      prisma as unknown as PrismaService,
      storage as unknown as StorageService,
    );
  });

  const detail = (district: string, ownerUserId: string, access = 'OFFICER_AND_OWNER') => ({
    id: 'v1',
    facilityId: 'f1',
    status: 'FIXING',
    facility: { id: 'f1', code: 'CS-1', name: 'A', district, ownerUserId },
    evidences: [
      {
        id: 'e1',
        violationId: 'v1',
        fileUrl: 'evidences/abc.jpg',
        fileName: 'a.jpg',
        fileSize: 10,
        mimeType: 'image/jpeg',
        uploadedById: 'o1',
        uploadedBy: { id: 'o1', fullName: 'Chủ' },
        uploadedByRole: 'OWNER',
        accessLevel: access,
        note: null,
        createdAt: new Date('2026-12-13T00:00:00.000Z'),
      },
    ],
  });

  describe('findAll', () => {
    it('lọc theo facilityId/status/severity và phân trang', async () => {
      prisma.violation.count.mockResolvedValue(45);
      const res = await service.findAll(
        admin,
        { facilityId: 'f1', status: 'OPEN', severity: 'MAJOR', page: 2, limit: 20 },
        now,
      );
      expect(prisma.violation.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 20,
          take: 20,
          where: {
            facility: { AND: [{}, { deletedAt: null }] },
            facilityId: 'f1',
            status: 'OPEN',
            severity: 'MAJOR',
          },
        }),
      );
      expect(res.meta).toEqual({ page: 2, limit: 20, total: 45, totalPages: 3 });
    });

    it('tự đánh dấu OVERDUE cho vi phạm OPEN quá hạn', async () => {
      await service.findAll(admin, {}, now);
      expect(prisma.violation.updateMany).toHaveBeenCalledWith({
        where: { status: 'OPEN', deadline: { lt: now } },
        data: { status: 'OVERDUE' },
      });
    });

    it('OWNER chỉ thấy cơ sở của mình', async () => {
      await service.findAll(owner, {}, now);
      expect(prisma.violation.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            facility: { AND: [{ ownerUserId: 'o1' }, { deletedAt: null }] },
          },
        }),
      );
    });

    it('INSPECTOR, LEADER theo địa bàn; LEADER ALL và ADMIN không giới hạn', async () => {
      await service.findAll(inspectorQ1, {}, now);
      await service.findAll(leaderQ1, {}, now);
      const inspectorScope = {
        facility: {
          AND: [
            { OR: [{ assignedInspectorId: 'i1' }, { district: { in: ['Quận 1'] } }] },
            { deletedAt: null },
          ],
        },
      };
      const leaderScope = {
        facility: {
          AND: [{ district: { in: ['Quận 1'] } }, { deletedAt: null }],
        },
      };
      expect(prisma.violation.findMany).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ where: inspectorScope }),
      );
      expect(prisma.violation.findMany).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ where: leaderScope }),
      );
      await service.findAll(leaderAll, {}, now);
      await service.findAll(admin, {}, now);
      const everything = { facility: { AND: [{}, { deletedAt: null }] } };
      expect(prisma.violation.findMany).toHaveBeenNthCalledWith(
        3,
        expect.objectContaining({ where: everything }),
      );
      expect(prisma.violation.findMany).toHaveBeenNthCalledWith(
        4,
        expect.objectContaining({ where: everything }),
      );
    });
  });

  describe('findOne', () => {
    it('404 khi không tồn tại', async () => {
      prisma.violation.findUnique.mockResolvedValue(null);
      await expect(service.findOne(admin, 'v1', now)).rejects.toThrow(NotFoundException);
    });

    it('403: OWNER cơ sở khác, INSPECTOR và LEADER ngoài địa bàn', async () => {
      prisma.violation.findUnique.mockResolvedValue(detail('Quận 3', 'o2'));
      await expect(service.findOne(owner, 'v1', now)).rejects.toThrow(ForbiddenException);
      await expect(service.findOne(inspectorQ1, 'v1', now)).rejects.toThrow(
        ForbiddenException,
      );
      await expect(service.findOne(leaderQ1, 'v1', now)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('trả evidence có presignedUrl 300 giây và không lộ khóa gốc', async () => {
      prisma.violation.findUnique.mockResolvedValue(detail('Quận 1', 'o1'));
      const res = await service.findOne(inspectorQ1, 'v1', now);
      expect(storage.getPresignedUrl).toHaveBeenCalledWith('evidences/abc.jpg', 300);
      expect(res.evidences[0]).toEqual(
        expect.objectContaining({
          presignedUrl: 'http://signed/url',
          expiresInSeconds: 300,
          uploadedBy: { id: 'o1', fullName: 'Chủ' },
          violationId: 'v1',
        }),
      );
      expect(res.evidences[0]).not.toHaveProperty('fileUrl');
      expect(res.facility).not.toHaveProperty('ownerUserId');
    });

    it('OWNER không thấy evidence OFFICER_ONLY', async () => {
      prisma.violation.findUnique.mockResolvedValue(
        detail('Quận 1', 'o1', 'OFFICER_ONLY'),
      );
      const forOwner = await service.findOne(owner, 'v1', now);
      expect(forOwner.evidences).toHaveLength(0);
      const forAdmin = await service.findOne(admin, 'v1', now);
      expect(forAdmin.evidences).toHaveLength(1);
    });
  });
});
