/**
 * Kiểm soát phạm vi truy cập vi phạm/sự cố theo vai trò (chống IDOR).
 * Tái sử dụng đúng quy tắc phạm vi cơ sở của hệ thống (facility-scope.util.ts):
 * - ADMIN: toàn bộ; LEADER: theo địa bàn (rỗng/ALL = toàn thành phố);
 * - INSPECTOR: cơ sở được phân công hoặc thuộc địa bàn (không có địa bàn
 *   thì chỉ cơ sở được phân công); OWNER: chỉ cơ sở của mình.
 * Cơ sở đã xóa mềm không bao giờ nằm trong phạm vi.
 */
import { NotFoundException } from '@nestjs/common';
import { Prisma, RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import {
  assertFacilityAccess,
  buildFacilityScopeWhere,
} from '../../common/utils/facility-scope.util';

export interface FacilityScopeInfo {
  district: string;
  ownerUserId: string | null;
  assignedInspectorId: string | null;
  deletedAt?: Date | null;
}

function buildFacilityFilter(user: AuthenticatedUser): Prisma.FacilityWhereInput {
  return { AND: [buildFacilityScopeWhere(user), { deletedAt: null }] };
}

export function buildViolationScope(
  user: AuthenticatedUser,
): Prisma.ViolationWhereInput {
  return { facility: buildFacilityFilter(user) };
}

export function buildIncidentScope(
  user: AuthenticatedUser,
): Prisma.IncidentWhereInput {
  if (user.role === RoleCode.OWNER) {
    return { id: { in: [] } };
  }
  return { facility: buildFacilityFilter(user) };
}

export function assertViolationAccess(
  user: AuthenticatedUser,
  facility: FacilityScopeInfo,
  notFoundMessage = 'Không tìm thấy vi phạm',
): void {
  if (facility.deletedAt) {
    throw new NotFoundException(notFoundMessage);
  }
  assertFacilityAccess(user, {
    district: facility.district,
    ownerUserId: facility.ownerUserId,
    assignedInspectorId: facility.assignedInspectorId,
  });
}
