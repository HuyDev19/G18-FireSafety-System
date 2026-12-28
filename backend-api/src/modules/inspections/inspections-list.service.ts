import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { assertFacilityAccess } from '../../common/utils/facility-scope.util';
import { QueryInspectionsDto } from './dto/query-inspections.dto';
import { assertFacilityInScope } from './inspection-scope';

export const INSPECTION_LIST_SELECT = {
  id: true,
  scheduleId: true,
  facilityId: true,
  status: true,
  result: true,
  score: true,
  remediationDeadline: true,
  pdfHash: true,
  startedAt: true,
  finishedAt: true,
  approvedAt: true,
  createdAt: true,
  inspector: { select: { id: true, fullName: true } },
  approvedBy: { select: { id: true, fullName: true } },
} as const;

@Injectable()
export class InspectionsListService {
  constructor(private readonly prisma: PrismaService) {}

  async findByFacility(
    currentUser: AuthenticatedUser,
    query: QueryInspectionsDto,
  ) {
    const facility = await this.prisma.facility.findUnique({
      where: { id: query.facilityId },
      select: {
        id: true,
        district: true,
        ownerUserId: true,
        assignedInspectorId: true,
        deletedAt: true,
      },
    });
    if (!facility || facility.deletedAt) {
      throw new NotFoundException('Không tìm thấy cơ sở');
    }

    const where: Prisma.InspectionWhereInput = {
      facilityId: query.facilityId,
    };

    if (currentUser.role === RoleCode.OWNER) {
      if (facility.ownerUserId !== currentUser.id) {
        throw new ForbiddenException(
          'Chủ cơ sở chỉ được xem biên bản của chính mình',
        );
      }
      where.status = 'APPROVED';
    } else if (currentUser.role === RoleCode.LEADER) {
      assertFacilityInScope(currentUser, facility.district);
      if (query.status) {
        where.status = query.status;
      }
    } else if (currentUser.role === RoleCode.INSPECTOR) {
      assertFacilityAccess(currentUser, {
        district: facility.district,
        ownerUserId: facility.ownerUserId,
        assignedInspectorId: facility.assignedInspectorId,
      });
      where.OR = [
        { inspectorId: currentUser.id },
        { status: { in: ['SUBMITTED', 'APPROVED'] } },
      ];
      if (query.status) {
        where.status = query.status;
      }
    } else if (query.status) {
      where.status = query.status;
    }

    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 20));
    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      this.prisma.inspection.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ approvedAt: 'desc' }, { createdAt: 'desc' }],
        select: INSPECTION_LIST_SELECT,
      }),
      this.prisma.inspection.count({ where }),
    ]);

    return {
      data: items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }
}
