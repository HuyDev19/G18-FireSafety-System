/**
 * Quy tắc kiểm soát địa bàn (areaCode) cho module Inspections (FR-06).
 * - Gọi isAreaAllowed(user.areaCode, district) KHÔNG truyền tham số role,
 *   vì isAreaAllowed đã trả true cho ADMIN/LEADER nếu có role.
 */
import { ForbiddenException } from '@nestjs/common';
import { parseAreaCodes, isAreaAllowed } from '../../common/utils/area.util';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';

export function isScopedLeader(user: AuthenticatedUser): boolean {
  return (
    user.role === 'LEADER' &&
    !!user.areaCode &&
    !parseAreaCodes(user.areaCode).includes('ALL')
  );
}

export function assertFacilityInScope(
  user: AuthenticatedUser,
  district?: string | null,
): void {
  if (isScopedLeader(user) && !isAreaAllowed(user.areaCode, district)) {
    throw new ForbiddenException(
      'Bạn không có quyền thao tác biên bản của cơ sở ' +
      'ngoài địa bàn phụ trách',
    );
  }
}

export function leaderDistrictFilter(
  user: AuthenticatedUser,
): { district?: { in: string[] } } {
  if (isScopedLeader(user)) {
    return { district: { in: parseAreaCodes(user.areaCode) } };
  }
  return {};
}
