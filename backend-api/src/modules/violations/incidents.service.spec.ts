import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { RiskLevelCode, RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RiskService } from '../facilities/risk.service';
import { IncidentsService } from './incidents.service';

const user = (role: RoleCode, id: string, areaCode: string | null = null): AuthenticatedUser => ({
  id,
  role,
  areaCode,
  email: `${id}@x.vn`,
  fullName: id,
});

describe('IncidentsService', () => {
  let service: IncidentsService;
  let tx: { incident: { create: jest.Mock } };
  let prisma: {
    facility: { findFirst: jest.Mock };
    incident: { findMany: jest.Mock; count: jest.Mock };
    $transaction: jest.Mock;
  };
  let risk: { recalculateFacilityRisk: jest.Mock };
  let audit: { createLog: jest.Mock };

  const admin = user(RoleCode.ADMIN, 'a1');
  const leaderQ1 = user(RoleCode.LEADER, 'l1', 'Quận 1');
  const inspectorQ1 = user(RoleCode.INSPECTOR, 'i1', 'Quận 1');
  const owner = user(RoleCode.OWNER, 'o1');
  const now = new Date('2026-12-13T10:00:00.000Z');
  const allScope = { facility: { AND: [{}, { deletedAt: null }] } };

  const facilityMock = (district = 'Quận 1') => ({
    id: 'f1',
    district,
    ownerUserId: 'o1',
    assignedInspectorId: null,
    riskScore: 58,
    riskLevel: RiskLevelCode.MEDIUM,
  });

  beforeEach(() => {
    tx = { incident: { create: jest.fn().mockResolvedValue({ id: 'inc-1' }) } };
    prisma = {
      facility: { findFirst: jest.fn().mockResolvedValue(facilityMock()) },
      incident: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      $transaction: jest.fn().mockImplementation(async (fn: (t: typeof tx) => unknown) => fn(tx)),
    };
    risk = {
      recalculateFacilityRisk: jest.fn().mockResolvedValue({
        appliedScore: 68,
        appliedRiskLevel: RiskLevelCode.HIGH,
      }),
    };
    audit = { createLog: jest.fn().mockResolvedValue(null) };
    service = new IncidentsService(
      prisma as unknown as PrismaService,
      audit as unknown as AuditService,
      risk as unknown as RiskService,
    );
  });

  describe('findAll', () => {
    it('lọc và phân trang đúng', async () => {
      prisma.incident.count.mockResolvedValue(30);
      const res = await service.findAll(admin, {
        facilityId: 'f1',
        incidentType: 'FIRE',
        fromDate: '2026-01-01T00:00:00.000Z',
        toDate: '2026-12-31T23:59:59.000Z',
        page: 2,
        limit: 10,
      });
      expect(prisma.incident.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 10,
          take: 10,
          orderBy: { occurredAt: 'desc' },
          where: expect.objectContaining({ facilityId: 'f1', incidentType: 'FIRE' }),
        }),
      );
      expect(res.meta).toEqual({ page: 2, limit: 10, total: 30, totalPages: 3 });
    });

    it('phạm vi theo ADMIN, LEADER và INSPECTOR; OWNER bị chặn 403', async () => {
      await service.findAll(admin, {});
      await service.findAll(leaderQ1, {});
      await service.findAll(inspectorQ1, {});
      expect(prisma.incident.findMany).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ where: allScope }),
      );
      expect(prisma.incident.findMany).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          where: {
            facility: { AND: [{ district: { in: ['Quận 1'] } }, { deletedAt: null }] },
          },
        }),
      );
      expect(prisma.incident.findMany).toHaveBeenNthCalledWith(
        3,
        expect.objectContaining({
          where: {
            facility: {
              AND: [
                { OR: [{ assignedInspectorId: 'i1' }, { district: { in: ['Quận 1'] } }] },
                { deletedAt: null },
              ],
            },
          },
        }),
      );
      await expect(service.findAll(owner, {})).rejects.toThrow(ForbiddenException);
    });

    it('LEADER areaCode null và ALL thấy toàn thành phố', async () => {
      const leaderNull = user(RoleCode.LEADER, 'l2', null);
      const leaderAll = user(RoleCode.LEADER, 'l3', 'ALL');
      await service.findAll(leaderNull, {});
      await service.findAll(leaderAll, {});
      expect(prisma.incident.findMany).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ where: allScope }),
      );
      expect(prisma.incident.findMany).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ where: allScope }),
      );
    });

    it('toDate YYYY-MM-DD -> 23:59:59.999Z; ISO đầy đủ giữ nguyên', async () => {
      await service.findAll(admin, { toDate: '2026-12-13' });
      await service.findAll(admin, { toDate: '2026-12-13T12:30:00.000Z' });
      expect(prisma.incident.findMany).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          where: {
            ...allScope,
            occurredAt: { lte: new Date('2026-12-13T23:59:59.999Z') },
          },
        }),
      );
      expect(prisma.incident.findMany).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          where: {
            ...allScope,
            occurredAt: { lte: new Date('2026-12-13T12:30:00.000Z') },
          },
        }),
      );
    });
  });

  describe('create', () => {
    it('FIRE -> tạo + gọi recalculateFacilityRisk với INCIDENT_REPORTED và tx', async () => {
      const res = await service.create(
        inspectorQ1,
        { facilityId: 'f1', incidentType: 'FIRE', description: 'Cháy kho' },
        '1.2.3.4',
        now,
      );
      expect(risk.recalculateFacilityRisk).toHaveBeenCalledWith(
        'f1',
        expect.objectContaining({
          tx,
          triggerEvent: 'INCIDENT_REPORTED',
          performedByUserId: 'i1',
        }),
      );
      expect(res.risk).toEqual({
        scoreBefore: 58,
        scoreAfter: 68,
        levelBefore: RiskLevelCode.MEDIUM,
        levelAfter: RiskLevelCode.HIGH,
      });
      expect(audit.createLog).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'CREATE_INCIDENT', ipAddress: '1.2.3.4' }),
      );
    });

    it('ELECTRICAL -> tạo sự cố nhưng KHÔNG gọi recalculateFacilityRisk', async () => {
      const res = await service.create(
        leaderQ1,
        { facilityId: 'f1', incidentType: 'ELECTRICAL', description: 'Chập điện' },
        '1.2.3.4',
        now,
      );
      expect(risk.recalculateFacilityRisk).not.toHaveBeenCalled();
      expect(res.risk).toBeNull();
      expect(audit.createLog).toHaveBeenCalledTimes(1);
    });

    it('cơ sở không tồn tại -> 404; ngoài địa bàn -> 403', async () => {
      prisma.facility.findFirst.mockResolvedValueOnce(null);
      await expect(
        service.create(admin, { facilityId: 'f1', description: 'Sự cố' }, undefined, now),
      ).rejects.toThrow(NotFoundException);

      prisma.facility.findFirst.mockResolvedValueOnce(facilityMock('Quận 3'));
      await expect(
        service.create(inspectorQ1, { facilityId: 'f1', description: 'Sự cố' }, undefined, now),
      ).rejects.toThrow(ForbiddenException);
    });

    it('occurredAt tương lai -> 400; description rỗng -> 400', async () => {
      await expect(
        service.create(
          admin,
          { facilityId: 'f1', description: 'Sự cố', occurredAt: '2026-12-14T00:00:00.000Z' },
          undefined,
          now,
        ),
      ).rejects.toThrow('Thời điểm xảy ra sự cố không được ở tương lai');

      await expect(
        service.create(admin, { facilityId: 'f1', description: '   ' }, undefined, now),
      ).rejects.toThrow(BadRequestException);
    });

    it('transaction lỗi -> không ghi audit', async () => {
      prisma.$transaction.mockRejectedValue(new Error('DB lỗi'));
      await expect(
        service.create(admin, { facilityId: 'f1', description: 'Cháy' }, undefined, now),
      ).rejects.toThrow('DB lỗi');
      expect(audit.createLog).not.toHaveBeenCalled();
    });

    it('OWNER gọi POST /incidents -> 403', async () => {
      await expect(
        service.create(owner, { facilityId: 'f1', description: 'Cháy' }, undefined, now),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
