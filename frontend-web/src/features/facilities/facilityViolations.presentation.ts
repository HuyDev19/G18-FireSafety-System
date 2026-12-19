import type { RoleCode } from '../../types/pccc.types';
import type { FacilityDetail } from './facilities.types';
import type { ViolationAccessContext } from './facilityViolations.permissions';
import type { ViolationErrorCode, ViolationSeverity, ViolationStatus } from './facilityViolations.types';

export const violationStatusLabels: Record<ViolationStatus, string> = {
  OPEN: 'Đang mở', OVERDUE: 'Quá hạn', FIXING: 'Đang chờ nghiệm thu', RESOLVED: 'Đã khắc phục',
};
export const violationSeverityLabels: Record<ViolationSeverity, string> = {
  MINOR: 'Nhẹ', MAJOR: 'Nghiêm trọng', CRITICAL: 'Đặc biệt nghiêm trọng',
};
export const violationRoleLabels: Record<RoleCode, string> = {
  ADMIN: 'Quản trị viên', LEADER: 'Lãnh đạo', INSPECTOR: 'Cán bộ kiểm tra', OWNER: 'Chủ cơ sở',
};
export const violationNumberFormat = new Intl.NumberFormat('vi-VN');
const dateOptions = { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' } as const;
const dayFormat = new Intl.DateTimeFormat('vi-VN', dateOptions);
const timeFormat = new Intl.DateTimeFormat('vi-VN', { ...dateOptions, hour: '2-digit', minute: '2-digit' });
export function formatViolationDate(value: string, withTime = false): string {
  return (withTime ? timeFormat : dayFormat).format(new Date(value));
}
export function canRetryViolation(code: ViolationErrorCode): boolean {
  return !['BAD_REQUEST', 'UNAUTHORIZED', 'FORBIDDEN', 'NOT_FOUND', 'CANCELED'].includes(code);
}
export type ViolationFacilityContext = Pick<FacilityDetail, 'id' | 'name' | 'ownerUserId' | 'assignedInspectorId' | 'district'>;
/** The parent receives this full context from an authorized GET facility, not the reduced violation DTO.
 * INSPECTOR access includes assignment OR area in the Backend; do not infer area from display strings.
 * A successful authorized facility request confirms that scope. Backend rechecks every upload.
 */
export function violationAccessContext(facility: ViolationFacilityContext): ViolationAccessContext {
  return { facilityId: facility.id, ownerUserId: facility.ownerUserId, inspectorAccess: 'confirmed' };
}
