import { ForbiddenException } from '@nestjs/common';
import { Prisma, RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../decorators/current-user.decorator';
import { isAreaAllowed, parseAreaCodes } from './area.util';

export interface FacilityScopeTarget {
  district: string;
  ownerUserId: string | null;
  assignedInspectorId: string | null;
}

/**
 * Xây dựng bộ lọc phạm vi cơ sở theo vai trò & địa bàn (chống IDOR).
 */
export function buildFacilityScopeWhere(
  currentUser: AuthenticatedUser,
): Prisma.FacilityWhereInput {
  if (currentUser.role === RoleCode.ADMIN) {
    return {};
  }

  if (currentUser.role === RoleCode.OWNER) {
    return { ownerUserId: currentUser.id };
  }

  const areas = parseAreaCodes(currentUser.areaCode);
  if (currentUser.role === RoleCode.LEADER) {
    if (areas.length === 0 || areas.includes('ALL')) {
      return {};
    }
    return { district: { in: areas } };
  }

  // INSPECTOR
  if (areas.includes('ALL')) {
    return {};
  }
  if (areas.length > 0) {
    return {
      OR: [{ assignedInspectorId: currentUser.id }, { district: { in: areas } }],
    };
  }
  return { assignedInspectorId: currentUser.id };
}

/**
 * Kiểm tra quyền truy cập/chỉnh sửa một bản ghi cơ sở cụ thể theo vai trò & địa bàn.
 */
export function assertFacilityAccess(
  currentUser: AuthenticatedUser,
  facility: FacilityScopeTarget,
): void {
  if (currentUser.role === RoleCode.ADMIN) {
    return;
  }

  if (currentUser.role === RoleCode.OWNER) {
    if (facility.ownerUserId !== currentUser.id) {
      throw new ForbiddenException('Chủ cơ sở chỉ được xem thông tin cơ sở thuộc sở hữu của mình');
    }
    return;
  }

  if (currentUser.role === RoleCode.INSPECTOR) {
    const isAssigned = facility.assignedInspectorId === currentUser.id;
    const isAllowedArea = isAreaAllowed(
      currentUser.areaCode,
      facility.district,
      currentUser.role,
    );
    if (!isAssigned && !isAllowedArea) {
      throw new ForbiddenException('Bạn không có quyền truy cập cơ sở ngoài địa bàn phụ trách');
    }
    return;
  }

  if (
    currentUser.role === RoleCode.LEADER &&
    currentUser.areaCode &&
    !parseAreaCodes(currentUser.areaCode).includes('ALL')
  ) {
    if (!isAreaAllowed(currentUser.areaCode, facility.district, currentUser.role)) {
      throw new ForbiddenException('Lãnh đạo không có quyền truy cập cơ sở ngoài địa bàn phụ trách');
    }
  }
}
