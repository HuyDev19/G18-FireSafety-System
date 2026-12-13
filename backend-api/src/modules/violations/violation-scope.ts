/**
 * Kiểm soát phạm vi truy cập vi phạm theo vai trò (chống IDOR).
 * - ADMIN: toàn bộ.
 * - LEADER: toàn thành phố nếu areaCode rỗng/ALL, ngược lại theo địa bàn.
 * - INSPECTOR: theo địa bàn (areaCode) của mình.
 * - OWNER: chỉ cơ sở có ownerUserId trùng với tài khoản.
 */
import { ForbiddenException } from '@nestjs/common';
import { Prisma, RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { isAreaAllowed, parseAreaCodes } from '../../common/utils/area.util';

export interface FacilityScopeInfo {
  district?: string | null;
  ownerUserId?: string | null;
}

function scopedAreas(user: AuthenticatedUser): string[] | null {
  const areas = parseAreaCodes(user.areaCode);
  if (areas.length === 0 || areas.includes('ALL')) {
    return null;
  }
  return areas;
}

export function buildViolationScope(
  user: AuthenticatedUser,
): Prisma.ViolationWhereInput {
  if (user.role === RoleCode.OWNER) {
    return { facility: { ownerUserId: user.id } };
  }
  if (user.role === RoleCode.LEADER || user.role === RoleCode.INSPECTOR) {
    const areas = scopedAreas(user);
    return areas ? { facility: { district: { in: areas } } } : {};
  }
  if (user.role === RoleCode.ADMIN) {
    return {};
  }
  return { id: { in: [] } };
}

export function buildIncidentScope(
  user: AuthenticatedUser,
): Prisma.IncidentWhereInput {
  if (user.role === RoleCode.LEADER || user.role === RoleCode.INSPECTOR) {
    const areas = scopedAreas(user);
    return areas ? { facility: { district: { in: areas } } } : {};
  }
  if (user.role === RoleCode.ADMIN) {
    return {};
  }
  return { id: { in: [] } };
}

export function canAccessFacility(
  user: AuthenticatedUser,
  facility: FacilityScopeInfo,
): boolean {
  if (user.role === RoleCode.ADMIN) {
    return true;
  }
  if (user.role === RoleCode.OWNER) {
    return !!facility.ownerUserId && facility.ownerUserId === user.id;
  }
  if (user.role === RoleCode.LEADER || user.role === RoleCode.INSPECTOR) {
    return scopedAreas(user) === null
      ? true
      : isAreaAllowed(user.areaCode, facility.district);
  }
  return false;
}

export function assertViolationAccess(
  user: AuthenticatedUser,
  facility: FacilityScopeInfo,
): void {
  if (!canAccessFacility(user, facility)) {
    throw new ForbiddenException(
      'Bạn không có quyền thao tác vi phạm của cơ sở ngoài phạm vi phụ trách',
    );
  }
}
