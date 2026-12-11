import { apiClient } from '../../services/apiClient';
import { scheduleQueryDay, serializeSchedulePlannedDate } from './scheduleDates';
import { normalizeSchedulesError, parseSchedule, SchedulesApiError, type SchedulesErrorCode } from './schedules.api';
import { canUpdateSchedule, type ScheduleAction, type ScheduleActor } from './schedulePermissions';
import type { Schedule, UpdateScheduleStatusPayload } from './schedules.types';

export type ScheduleUpdateFields = Partial<Record<'day' | 'note', string>>;
export class ScheduleUpdateError extends Error {
  constructor(public readonly code: SchedulesErrorCode, public readonly uncertain = false,
    public readonly fields: ScheduleUpdateFields = {}, public readonly requiresRefresh = false, message?: string) {
    super(message ?? (uncertain ? 'Chưa xác nhận kết quả cập nhật. Hãy đóng cửa sổ, kiểm tra lại lịch trước khi gửi yêu cầu khác.'
      : code === 'UNAUTHORIZED' ? 'Phiên đăng nhập không còn hợp lệ. Vui lòng đăng nhập lại.'
      : code === 'FORBIDDEN' ? 'Bạn không có quyền thực hiện thao tác này.'
      : code === 'NOT_FOUND' ? 'Lịch kiểm tra không còn tồn tại. Vui lòng tải lại dữ liệu.'
      : code === 'CONFLICT' ? 'Lịch đã thay đổi hoặc trùng lịch. Vui lòng kiểm tra lại dữ liệu.'
      : code === 'BAD_REQUEST' ? 'Thông tin cập nhật chưa hợp lệ. Vui lòng kiểm tra ngày, lý do và trạng thái lịch.'
      : code === 'RATE_LIMITED' ? 'Có quá nhiều yêu cầu. Vui lòng đợi một lát rồi thử lại.'
      : 'Chưa thể kiểm tra lịch hiện tại. Không gửi cập nhật; vui lòng thử lại sau.'));
    this.name = 'ScheduleUpdateError';
  }
}

export function buildScheduleUpdate(schedule: Schedule, action: ScheduleAction, actor: ScheduleActor | null,
  day: string, note: string): UpdateScheduleStatusPayload {
  if (!canUpdateSchedule(schedule, action, actor)) throw new ScheduleUpdateError('FORBIDDEN');
  if (action === 'start') return { status: 'IN_PROGRESS' };
  const fields: ScheduleUpdateFields = {}, reason = note.trim();
  if (!reason) fields.note = 'Vui lòng nhập lý do.';
  else if (Array.from(reason).length > 500) fields.note = 'Lý do không được quá 500 ký tự.';
  let plannedDate: string | undefined;
  if (action === 'reschedule') {
    try { plannedDate = serializeSchedulePlannedDate(day); }
    catch { fields.day = 'Vui lòng chọn ngày dự kiến hợp lệ.'; }
    if (plannedDate && day === scheduleQueryDay(schedule.plannedDate)) fields.day = 'Ngày mới phải khác ngày hiện tại.';
  }
  if (Object.keys(fields).length) throw new ScheduleUpdateError('BAD_REQUEST', false, fields);
  return action === 'cancel' ? { status: 'CANCELLED', rescheduleNote: reason }
    : { status: schedule.status === 'OVERDUE' ? 'PLANNED' : schedule.status, plannedDate, rescheduleNote: reason };
}

function readSchedule(value: unknown): Schedule {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new SchedulesApiError('MALFORMED_RESPONSE');
  const envelope = value as Record<string, unknown>;
  if (envelope.success !== true || typeof envelope.message !== 'string') throw new SchedulesApiError('MALFORMED_RESPONSE');
  return parseSchedule(envelope.data);
}
function sameRevision(left: Schedule, right: Schedule): boolean {
  return left.id === right.id && left.status === right.status && left.plannedDate === right.plannedDate
    && left.updatedAt === right.updatedAt && left.rescheduleNote === right.rescheduleNote
    && left.facilityId === right.facilityId && left.inspectorId === right.inspectorId && left.inspectionType === right.inspectionType;
}
const businessMessages: Record<string, string> = {
  'Cơ sở đã có lịch kiểm tra chưa hoàn thành trong cùng ngày dự kiến': 'Cơ sở đã có lịch chưa hoàn thành trong ngày này. Vui lòng chọn ngày khác.',
  'Ngày dự kiến mới không được sớm hơn đầu ngày hôm nay': 'Ngày dự kiến mới không được nằm trong quá khứ.',
  'Lịch kiểm tra định kỳ phải được báo trước tối thiểu 3 ngày làm việc (NĐ 105/2025 Điều 14)': 'Lịch định kỳ phải được báo trước tối thiểu 3 ngày làm việc. Vui lòng chọn ngày khác.',
  'Vui lòng nhập ghi chú lý do (rescheduleNote) khi dời ngày hoặc hủy lịch kiểm tra': 'Vui lòng nhập lý do dời hoặc hủy lịch.',
  'Lịch kiểm tra định kỳ không được đặt vào cuối tuần hoặc ngày lễ': 'Lịch định kỳ không được đặt vào cuối tuần hoặc ngày lễ.',
};

export async function updateSchedule(schedule: Schedule, action: ScheduleAction, actor: ScheduleActor | null,
  day: string, note: string, signal: AbortSignal): Promise<Schedule> {
  const payload = buildScheduleUpdate(schedule, action, actor, day, note);
  let sent = false;
  try {
    if (signal.aborted) throw new SchedulesApiError('CANCELED');
    // Detect a stale modal snapshot before writing. This is not a server-side version lock.
    const latest = readSchedule(await apiClient.get(`/schedules/${encodeURIComponent(schedule.id)}`, { signal }));
    if (!sameRevision(schedule, latest)) throw new ScheduleUpdateError('CONFLICT', false, {}, true,
      'Lịch đã thay đổi từ khi mở cửa sổ. Hãy đóng và kiểm tra lại dữ liệu trước khi thao tác.');
    if (signal.aborted) throw new SchedulesApiError('CANCELED');
    if (!canUpdateSchedule(latest, action, actor)) throw new ScheduleUpdateError('FORBIDDEN');
    sent = true;
    const result = readSchedule(await apiClient.patch(`/schedules/${encodeURIComponent(schedule.id)}/status`, payload, { signal }));
    if (result.id !== schedule.id || result.facilityId !== schedule.facilityId || result.inspectorId !== schedule.inspectorId
      || result.inspectionType !== schedule.inspectionType || result.status !== payload.status
      || Date.parse(result.plannedDate) !== Date.parse(payload.plannedDate ?? schedule.plannedDate)
      || result.rescheduleNote !== (payload.rescheduleNote ?? schedule.rescheduleNote)) throw new SchedulesApiError('MALFORMED_RESPONSE');
    if (signal.aborted) throw new SchedulesApiError('CANCELED');
    return result;
  } catch (error: unknown) {
    if (error instanceof ScheduleUpdateError) throw error;
    const normalized = normalizeSchedulesError(error);
    const uncertain = sent && ['NETWORK_ERROR', 'TIMEOUT', 'SERVER_ERROR', 'MALFORMED_RESPONSE', 'UNKNOWN', 'CANCELED'].includes(normalized.code);
    // Only known business messages are displayed, never raw diagnostics or Axios objects.
    const response = (error as { response?: { data?: { message?: unknown } } } | null)?.response?.data;
    const message = !uncertain && (normalized.code === 'BAD_REQUEST' || normalized.code === 'CONFLICT')
      && typeof response?.message === 'string' ? businessMessages[response.message] : undefined;
    const fields: ScheduleUpdateFields = message && normalized.code === 'BAD_REQUEST'
      ? (response?.message === 'Vui lòng nhập ghi chú lý do (rescheduleNote) khi dời ngày hoặc hủy lịch kiểm tra' ? { note: message } : { day: message }) : {};
    throw new ScheduleUpdateError(normalized.code, uncertain, fields,
      normalized.code === 'NOT_FOUND' || normalized.code === 'FORBIDDEN', message);
  }
}
