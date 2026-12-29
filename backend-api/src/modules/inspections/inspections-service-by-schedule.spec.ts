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
    };
    service = new InspectionsService(prisma as unknown as PrismaService);
  });

  const scheduleMock = {
    id: 'sch-1',
    facilityId: 'fac-1',
    inspectorId: 'i1',
    status: 'PLANNED',
    facility: {
      id: 'fac-1',
      district: 'Quận 1',
      ownerUserId: 'o1',
      assignedInspectorId: null as string | null,
      deletedAt: null as Date | null,
    },
  };

  const inspectionMock = {
    id: 'ins-1',
    scheduleId: 'sch-1',
    facilityId: 'fac-1',
    inspectorId: 'i1',
    status: 'APPROVED',
  };

  it('INSPECTOR khác người -> 403 ngay cả khi chưa có biên bản', async () => {
    prisma.inspectionSchedule.findUnique.mockResolvedValue(scheduleMock);
    prisma.inspection.findUnique.mockResolvedValue(null);
    await expect(
      service.getInspectionBySchedule(inspectorOther, 'sch-1'),
    ).rejects.toThrow(new ForbiddenException(PEER_INSPECTION_FORBIDDEN_MSG));
  });

  it('INSPECTOR khác cùng địa bàn, biên bản APPROVED / SUBMITTED -> trả biên bản', async () => {
    prisma.inspectionSchedule.findUnique.mockResolvedValue(scheduleMock);
    for (const status of ['APPROVED', 'SUBMITTED']) {
      prisma.inspection.findUnique.mockResolvedValue({ ...inspectionMock, status });
      const res = await service.getInspectionBySchedule(inspectorOther, 'sch-1');
      expect(res.id).toBe('ins-1');
    }
  });

  it('INSPECTOR khác cùng địa bàn, biên bản DRAFT / REJECTED -> 403', async () => {
    prisma.inspectionSchedule.findUnique.mockResolvedValue(scheduleMock);
    for (const status of ['DRAFT', 'REJECTED']) {
      prisma.inspection.findUnique.mockResolvedValue({ ...inspectionMock, status });
      await expect(
        service.getInspectionBySchedule(inspectorOther, 'sch-1'),
      ).rejects.toThrow(new ForbiddenException(PEER_INSPECTION_FORBIDDEN_MSG));
    }
  });

  it('INSPECTOR khác ngoài địa bàn, biên bản APPROVED -> 403', async () => {
    prisma.inspectionSchedule.findUnique.mockResolvedValue({
      ...scheduleMock,
      facility: { ...scheduleMock.facility, district: 'Quận 7' },
    });
    prisma.inspection.findUnique.mockResolvedValue(inspectionMock);
    await expect(
      service.getInspectionBySchedule(inspectorOther, 'sch-1'),
    ).rejects.toThrow(
      new ForbiddenException(
        'Bạn không có quyền truy cập cơ sở ngoài địa bàn phụ trách',
      ),
    );
  });

  it('chính chủ, chưa có biên bản -> 404 đúng thông điệp', async () => {
    prisma.inspectionSchedule.findUnique.mockResolvedValue(scheduleMock);
    prisma.inspection.findUnique.mockResolvedValue(null);
    await expect(
      service.getInspectionBySchedule(inspectorUser, 'sch-1'),
    ).rejects.toThrow(new NotFoundException('Lịch kiểm tra này chưa có biên bản'));
  });

  it('chính chủ ngoài địa bàn, có biên bản -> trả biên bản', async () => {
    prisma.inspectionSchedule.findUnique.mockResolvedValue({
      ...scheduleMock,
      facility: { ...scheduleMock.facility, district: 'Quận 7' },
    });
    prisma.inspection.findUnique.mockResolvedValue({
      ...inspectionMock,
      status: 'DRAFT',
    });
    const res = await service.getInspectionBySchedule(inspectorUser, 'sch-1');
    expect(res.id).toBe('ins-1');
  });

  it('cơ sở xóa mềm -> 404 (cả INSPECTOR khác, không truy vấn biên bản)', async () => {
    prisma.inspectionSchedule.findUnique.mockResolvedValue({
      ...scheduleMock,
      facility: {
        ...scheduleMock.facility,
        district: 'Quận 7',
        deletedAt: new Date('2026-12-20T00:00:00.000Z'),
      },
    });
    await expect(
      service.getInspectionBySchedule(inspectorOther, 'sch-1'),
    ).rejects.toThrow(new NotFoundException('Không tìm thấy lịch kiểm tra'));
    expect(prisma.inspection.findUnique).not.toHaveBeenCalled();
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
