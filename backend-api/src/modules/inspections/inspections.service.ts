import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { assertFacilityInScope } from './inspection-scope';
import { INSPECTION_INCLUDE } from './inspection-include';

@Injectable()
export class InspectionsService {
  constructor(private readonly prisma: PrismaService) {}

  async getCriteria() {
    const criteria = await this.prisma.inspectionCriteria.findMany({
      where: { isActive: true },
      select: {
        id: true,
        groupName: true,
        content: true,
        weight: true,
        isMandatory: true,
        facilityTypeId: true,
      },
      orderBy: [{ groupName: 'asc' }, { content: 'asc' }],
    });
    return criteria;
  }

  async getInspection(
    currentUser: AuthenticatedUser,
    id: string,
  ) {
    const inspection = await this.prisma.inspection.findUnique({
      where: { id },
      include: {
        ...INSPECTION_INCLUDE,
        facility: {
          select: { ...INSPECTION_INCLUDE.facility.select, deletedAt: true },
        },
      },
    });
    if (!inspection) {
      throw new NotFoundException('Không tìm thấy biên bản kiểm tra');
    }
    const { deletedAt, ...facility } = inspection.facility;
    if (deletedAt) {
      throw new NotFoundException('Không tìm thấy biên bản kiểm tra');
    }

    const sanitized = { ...inspection, facility };
    this.assertAccess(currentUser, sanitized);

    return sanitized;
  }

  async getInspectionBySchedule(
    currentUser: AuthenticatedUser,
    scheduleId: string,
  ) {
    const schedule = await this.prisma.inspectionSchedule.findUnique({
      where: { id: scheduleId },
      select: {
        id: true,
        facilityId: true,
        inspectorId: true,
        status: true,
        facility: {
          select: { id: true, district: true, ownerUserId: true, deletedAt: true },
        },
      },
    });
    if (!schedule || schedule.facility?.deletedAt) {
      throw new NotFoundException('Không tìm thấy lịch kiểm tra');
    }

    if (currentUser.role === RoleCode.INSPECTOR) {
      if (schedule.inspectorId !== currentUser.id) {
        throw new ForbiddenException(
          'Bạn không có quyền xem biên bản kiểm tra của cán bộ khác',
        );
      }
    } else if (currentUser.role === RoleCode.OWNER) {
      if (schedule.facility.ownerUserId !== currentUser.id) {
        throw new ForbiddenException(
          'Chủ cơ sở chỉ được xem biên bản của chính mình',
        );
      }
    } else if (currentUser.role === RoleCode.LEADER) {
      assertFacilityInScope(currentUser, schedule.facility.district);
    }

    const inspection = await this.prisma.inspection.findUnique({
      where: { scheduleId },
      include: INSPECTION_INCLUDE,
    });
    if (!inspection) {
      throw new NotFoundException('Lịch kiểm tra này chưa có biên bản');
    }

    if (currentUser.role === RoleCode.OWNER && inspection.status !== 'APPROVED') {
      throw new ForbiddenException(
        'Chủ cơ sở chỉ được xem biên bản đã được duyệt của chính mình',
      );
    }

    return inspection;
  }

  private assertAccess(
    currentUser: AuthenticatedUser,
    inspection: {
      facility: { district: string | null; ownerUserId: string | null };
      inspectorId: string;
      status: string;
    },
    district?: string | null,
  ): void {
    const targetDistrict = district ?? inspection.facility.district;

    if (currentUser.role === RoleCode.INSPECTOR) {
      if (inspection.inspectorId !== currentUser.id) {
        throw new ForbiddenException(
          'Bạn không có quyền xem biên bản kiểm tra của cán bộ khác',
        );
      }
    } else if (currentUser.role === RoleCode.OWNER) {
      if (
        inspection.facility.ownerUserId !== currentUser.id ||
        inspection.status !== 'APPROVED'
      ) {
        throw new ForbiddenException(
          'Chủ cơ sở chỉ được xem biên bản đã được duyệt của chính mình',
        );
      }
    } else if (currentUser.role === RoleCode.LEADER) {
      assertFacilityInScope(currentUser, targetDistrict);
    }
  }
}
