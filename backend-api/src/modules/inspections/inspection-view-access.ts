import { ForbiddenException } from '@nestjs/common';
import { RoleCode } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { assertFacilityAccess } from '../../common/utils/facility-scope.util';

export interface ViewAccessFacility {
  district: string | null;
  ownerUserId: string | null;
  assignedInspectorId: string | null;
}

export interface ViewAccessInspection {
  inspectorId: string;
  status: string;
}

const PEER_VIEWABLE_STATUSES: ReadonlySet<string> = new Set([
  'SUBMITTED',
  'APPROVED',
]);

export const PEER_INSPECTION_FORBIDDEN_MSG =
  'Bạn không có quyền xem biên bản nháp hoặc bị từ chối của cán bộ khác';

/**
 * Kiểm tra quyền xem chi tiết biên bản kiểm tra của vai trò INSPECTOR.
 * - Chính chủ: luôn được phép (không ràng buộc địa bàn).
 * - Đồng nghiệp: cơ sở thuộc phạm vi (địa bàn hoặc phân công) và trạng thái
 *   biên bản phải là SUBMITTED hoặc APPROVED.
 */
export function assertInspectorCanView(
  user: AuthenticatedUser,
  facility: ViewAccessFacility,
  inspection: ViewAccessInspection | null,
  scheduleInspectorId?: string,
): void {
  if (user.role !== RoleCode.INSPECTOR) {
    return;
  }

  const ownerInspectorId = inspection
    ? inspection.inspectorId
    : scheduleInspectorId;
  if (ownerInspectorId === user.id) {
    return;
  }

  assertFacilityAccess(user, {
    district: facility.district ?? '',
    ownerUserId: facility.ownerUserId,
    assignedInspectorId: facility.assignedInspectorId,
  });

  if (!inspection || !PEER_VIEWABLE_STATUSES.has(inspection.status)) {
    throw new ForbiddenException(PEER_INSPECTION_FORBIDDEN_MSG);
  }
}
