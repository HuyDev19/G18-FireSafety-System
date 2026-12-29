import {
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { PEER_INSPECTION_FORBIDDEN_MSG } from './inspection-view-access';
import { InspectionsService } from './inspections.service';

interface MockPrisma {
  inspectionCriteria: { findMany: jest.Mock };
  inspection: { findUnique: jest.Mock };
  inspectionSchedule: { findUnique: jest.Mock };
}

describe('InspectionsService', () => {
  let service: InspectionsService;
  let prisma: MockPrisma;

  const adminUser: AuthenticatedUser = {
    id: 'a1', role: RoleCode.ADMIN, areaCode: null,
    email: 'a@b.vn', fullName: 'Admin',
  };
  const leaderScoped: AuthenticatedUser = {
    id: 'l1', role: RoleCode.LEADER, areaCode: 'Quận 1',
    email: 'l@b.vn', fullName: 'Leader',
  };
  const inspectorUser: AuthenticatedUser = {
    id: 'i1', role: RoleCode.INSPECTOR, areaCode: 'Quận 1',
    email: 'i@b.vn', fullName: 'Inspector',
  };
  const ownerUser: AuthenticatedUser = {
    id: 'o1', role: RoleCode.OWNER, areaCode: null,
    email: 'o@b.vn', fullName: 'Owner',
  };

  beforeEach(() => {
    prisma = {
      inspectionCriteria: { findMany: jest.fn() },
      inspection: { findUnique: jest.fn() },
      inspectionSchedule: { findUnique: jest.fn() },
    };
    service = new InspectionsService(prisma as unknown as PrismaService);
  });

  describe('getCriteria', () => {
    it('chỉ trả tiêu chí isActive=true', async () => {
      prisma.inspectionCriteria.findMany.mockResolvedValue([
        {
          id: 'c1', groupName: 'G1', content: 'C1', weight: 10,
          isMandatory: true, facilityTypeId: null, isActive: true,
        },
      ]);
      const res = await service.getCriteria();
      expect(res.length).toBe(1);
    });
  });

  describe('getInspection', () => {
    const insp = {
      id: 'ins-1', scheduleId: 'sch-1', facilityId: 'fac-1',
      inspectorId: 'i1', status: 'APPROVED',
      facility: {
        district: 'Quận 1',
        ownerUserId: 'o1',
        assignedInspectorId: null as string | null,
        deletedAt: null as Date | null,
      },
    };

    it('không tồn tại -> 404', async () => {
      prisma.inspection.findUnique.mockResolvedValue(null);
      await expect(service.getInspection(adminUser, 'ins-99'))
        .rejects.toThrow(NotFoundException);
    });

    it('INSPECTOR cùng địa bàn xem APPROVED/SUBMITTED người khác -> trả biên bản', async () => {
      for (const status of ['APPROVED', 'SUBMITTED']) {
        prisma.inspection.findUnique.mockResolvedValue({
          ...insp,
          inspectorId: 'other',
          status,
        });
        const res = await service.getInspection(inspectorUser, 'ins-1');
        expect(res.id).toBe('ins-1');
      }
    });

    it('INSPECTOR xem DRAFT / REJECTED của người khác cùng địa bàn -> 403', async () => {
      for (const status of ['DRAFT', 'REJECTED']) {
        prisma.inspection.findUnique.mockResolvedValue({
          ...insp,
          inspectorId: 'other',
          status,
        });
        await expect(service.getInspection(inspectorUser, 'ins-1')).rejects.toThrow(
          new ForbiddenException(PEER_INSPECTION_FORBIDDEN_MSG),
        );
      }
    });

    it('INSPECTOR ngoài địa bàn xem APPROVED của người khác -> 403', async () => {
      prisma.inspection.findUnique.mockResolvedValue({
        ...insp,
        inspectorId: 'other',
        status: 'APPROVED',
        facility: { ...insp.facility, district: 'Quận 7', assignedInspectorId: null },
      });
      await expect(service.getInspection(inspectorUser, 'ins-1')).rejects.toThrow(
        new ForbiddenException(
          'Bạn không có quyền truy cập cơ sở ngoài địa bàn phụ trách',
        ),
      );
    });

    it('INSPECTOR ngoài địa bàn được phân công cơ sở xem APPROVED người khác -> ok', async () => {
      prisma.inspection.findUnique.mockResolvedValue({
        ...insp,
        inspectorId: 'other',
        status: 'APPROVED',
        facility: { ...insp.facility, district: 'Quận 7', assignedInspectorId: 'i1' },
      });
      const res = await service.getInspection(inspectorUser, 'ins-1');
      expect(res.id).toBe('ins-1');
    });

    it('INSPECTOR xem biên bản của chính mình ngoài địa bàn -> vẫn OK', async () => {
      prisma.inspection.findUnique.mockResolvedValue({
        ...insp,
        inspectorId: 'i1',
        status: 'DRAFT',
        facility: { ...insp.facility, district: 'Quận 7', assignedInspectorId: null },
      });
      const res = await service.getInspection(inspectorUser, 'ins-1');
      expect(res.id).toBe('ins-1');
    });

    it('response getInspection không chứa assignedInspectorId và deletedAt', async () => {
      prisma.inspection.findUnique.mockResolvedValue({
        ...insp,
        facility: { ...insp.facility, assignedInspectorId: 'i1', deletedAt: null },
      });
      const res = await service.getInspection(inspectorUser, 'ins-1');
      expect('assignedInspectorId' in res.facility).toBe(false);
      expect('deletedAt' in res.facility).toBe(false);
    });

    it('OWNER xem biên bản chưa APPROVED -> 403', async () => {
      prisma.inspection.findUnique.mockResolvedValue({
        ...insp, status: 'SUBMITTED',
        facility: { ...insp.facility, ownerUserId: 'o1' },
      });
      await expect(service.getInspection(ownerUser, 'ins-1'))
        .rejects.toThrow(ForbiddenException);
    });

    it('OWNER đúng cơ sở + APPROVED -> ok', async () => {
      prisma.inspection.findUnique.mockResolvedValue({
        ...insp, facility: { ...insp.facility, ownerUserId: 'o1' },
      });
      const res = await service.getInspection(ownerUser, 'ins-1');
      expect(res.id).toBe('ins-1');
    });

    it('LEADER ngoài địa bàn -> 403', async () => {
      prisma.inspection.findUnique.mockResolvedValue({
        ...insp, facility: { ...insp.facility, district: 'Quận 3' },
      });
      await expect(service.getInspection(leaderScoped, 'ins-1'))
        .rejects.toThrow(ForbiddenException);
    });

    it('LEADER đúng địa bàn -> ok', async () => {
      prisma.inspection.findUnique.mockResolvedValue({
        ...insp, facility: { ...insp.facility, district: 'Quận 1' },
      });
      const res = await service.getInspection(leaderScoped, 'ins-1');
      expect(res.id).toBe('ins-1');
    });

    it('ADMIN tất cả -> ok', async () => {
      prisma.inspection.findUnique.mockResolvedValue({
        ...insp, facility: { ...insp.facility, district: 'Quận 10' },
      });
      const res = await service.getInspection(adminUser, 'ins-1');
      expect(res.id).toBe('ins-1');
    });
  });

  describe('getInspectionBySchedule', () => {
    it('lịch tồn tại nhưng chưa có biên bản -> 404', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue({
        id: 'sch-1', facilityId: 'fac-1', inspectorId: 'i1',
        status: 'COMPLETED',
        facility: { id: 'fac-1', district: 'Quận 1', ownerUserId: 'o1' },
      });
      prisma.inspection.findUnique.mockResolvedValue(null);
      await expect(service.getInspectionBySchedule(adminUser, 'sch-1'))
        .rejects.toThrow(NotFoundException);
    });

    it('lịch không tồn tại -> 404', async () => {
      prisma.inspectionSchedule.findUnique.mockResolvedValue(null);
      await expect(service.getInspectionBySchedule(adminUser, 'sch-99'))
        .rejects.toThrow(NotFoundException);
    });
  });
});
