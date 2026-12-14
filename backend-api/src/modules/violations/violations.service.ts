import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { StorageService } from '../../common/storage/storage.service';
import { QueryViolationsDto } from './dto/query-violations.dto';
import { mapEvidence } from './violation-evidence.mapper';
import { EVIDENCE_OFFICER_ONLY } from './violation-rules';
import { assertViolationAccess, buildViolationScope } from './violation-scope';

const FACILITY_SELECT = {
  id: true,
  code: true,
  name: true,
  district: true,
} as const;

@Injectable()
export class ViolationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  /** Tự động đánh dấu OVERDUE cho vi phạm OPEN đã quá hạn khắc phục. */
  async markOverdue(now: Date = new Date()): Promise<number> {
    const result = await this.prisma.violation.updateMany({
      where: { status: 'OPEN', deadline: { lt: now } },
      data: { status: 'OVERDUE' },
    });
    return result.count;
  }

  async findAll(
    currentUser: AuthenticatedUser,
    query: QueryViolationsDto,
    now: Date = new Date(),
  ) {
    await this.markOverdue(now);
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 20));
    const where: Prisma.ViolationWhereInput = {
      ...buildViolationScope(currentUser),
    };
    if (query.facilityId) where.facilityId = query.facilityId;
    if (query.status) where.status = query.status;
    if (query.severity) where.severity = query.severity;

    const [items, total] = await Promise.all([
      this.prisma.violation.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [{ deadline: 'asc' }, { createdAt: 'desc' }],
        include: { facility: { select: FACILITY_SELECT } },
      }),
      this.prisma.violation.count({ where }),
    ]);

    return {
      data: items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(
    currentUser: AuthenticatedUser,
    id: string,
    now: Date = new Date(),
  ) {
    await this.markOverdue(now);
    const violation = await this.prisma.violation.findUnique({
      where: { id },
      include: {
        facility: {
          select: {
            ...FACILITY_SELECT,
            ownerUserId: true,
            assignedInspectorId: true,
            deletedAt: true,
          },
        },
        evidences: {
          orderBy: { createdAt: 'asc' },
          include: { uploadedBy: { select: { id: true, fullName: true } } },
        },
      },
    });
    if (!violation) {
      throw new NotFoundException('Không tìm thấy vi phạm');
    }
    assertViolationAccess(currentUser, violation.facility);

    const visible = violation.evidences.filter(
      (e) =>
        currentUser.role !== RoleCode.OWNER ||
        e.accessLevel !== EVIDENCE_OFFICER_ONLY,
    );
    const evidences = await Promise.all(
      visible.map((e) => mapEvidence(this.storage, e)),
    );
    const { id: facilityId, code, name, district } = violation.facility;
    const facility = { id: facilityId, code, name, district };
    return { ...violation, facility, evidences };
  }
}
