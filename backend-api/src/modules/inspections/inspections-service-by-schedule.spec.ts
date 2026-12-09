import {
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { InspectionsService } from './inspections.service';

interface MockPrisma {
  inspectionSchedule: { findUnique: jest.Mock };
  inspection: { findUnique: jest.Mock };
}

describe('InspectionsService - getInspectionBySchedule', () => {
  let service: InspectionsService;
  let prisma: MockPrisma;

  const inspectorUser: AuthenticatedUser = {
    id: 'i1', role: RoleCode.INSPECTOR, areaCode: 'Quận 1',
    email: 'i@b.vn', fullName: 'Inspector',
  };
  const inspectorOther: AuthenticatedUser = {
    id: 'i2', role: RoleCode.INSPECTOR, areaCode: 'Quận 1',
    email: 'j@b.vn', fullName: 'Other',
  };
  const ownerUser: AuthenticatedUser = {
    id: 'o1', role: RoleCode.OWNER, areaCode: null,
    email: 'o@b.vn', fullName: 'Owner',
  };
  const leaderScoped: AuthenticatedUser = {
    id: 'l1', role: RoleCode.LEADER, areaCode: 'Quận 1',
    email: 'l@b.vn', fullName: 'Leader',
  };

  beforeEach(() => {
    prisma = {
      inspectionSchedule: { findUnique: jest.fn() },
      inspection: { findUnique: jest.fn() },
    } as any;
    service = new InspectionsService(prisma as unknown as PrismaService);
  });

  const scheduleMock = {
    id: 'sch-1', facilityId: 'fac-1', inspectorId: 'i1',
    status: 'PLANNED',
    facility: { id: 'fac-1', district: 'Quận 1', ownerUserId: 'o1' },
  };

  it('INSPECTOR khác người -> 403 ngay cả khi chưa có biên bản', async () => {
    prisma.inspectionSchedule.findUnique.mockResolvedValue(scheduleMock);
    prisma.inspection.findUnique.mockResolvedValue(null);
    await expect(
      service.getInspectionBySchedule(inspectorOther, 'sch-1'),
    ).rejects.toThrow(ForbiddenException);
  });

  it('OWNER khác cơ sở -> 403 ngay cả khi chưa có biên bản', async () => {
    prisma.inspectionSchedule.findUnique.mockResolvedValue({
      ...scheduleMock, facility: { ...scheduleMock.facility, ownerUserId: 'o2' },
    });
    prisma.inspection.findUnique.mockResolvedValue(null);
    await expect(
      service.getInspectionBySchedule(ownerUser, 'sch-1'),
    ).rejects.toThrow(ForbiddenException);
  });

  it('LEADER ngoài địa bàn -> 403', async () => {
    prisma.inspectionSchedule.findUnique.mockResolvedValue({
      ...scheduleMock, facility: { ...scheduleMock.facility, district: 'Quận 3' },
    });
    prisma.inspection.findUnique.mockResolvedValue(null);
    await expect(
      service.getInspectionBySchedule(leaderScoped, 'sch-1'),
    ).rejects.toThrow(ForbiddenException);
  });

  it('đúng quyền nhưng chưa có biên bản -> 404', async () => {
    prisma.inspectionSchedule.findUnique.mockResolvedValue(scheduleMock);
    prisma.inspection.findUnique.mockResolvedValue(null);
    await expect(
      service.getInspectionBySchedule(inspectorUser, 'sch-1'),
    ).rejects.toThrow(NotFoundException);
  });
});
