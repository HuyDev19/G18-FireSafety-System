import { apiClient } from '../../services/apiClient';
import { isScheduleTimestamp, serializeSchedulePlannedDate, scheduleQueryDay, isScheduleDate } from './scheduleDates';
import { isInspectionType } from './schedules.presentation';
import { normalizeSchedulesError, parseSchedule, SchedulesApiError } from './schedules.api';
import type { CreatedSchedule, CreateSchedulePayload } from './schedules.types';

export type ScheduleCreateField = keyof CreateSchedulePayload;
export type ScheduleCreateErrors = Partial<Record<ScheduleCreateField, string>>;
const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const businessErrors: Record<string, ScheduleCreateErrors> = {
  'facilityId phải là UUID hợp lệ': { facilityId: 'Vui lòng chọn cơ sở hợp lệ.' },
  'inspectorId phải là UUID hợp lệ': { inspectorId: 'Vui lòng chọn cán bộ hợp lệ.' },
  'plannedDate phải là chuỗi ngày giờ ISO 8601 hợp lệ': { plannedDate: 'Vui lòng chọn ngày hợp lệ.' },
  'inspectionType phải là PERIODIC, SURPRISE hoặc REINSPECTION': { inspectionType: 'Vui lòng chọn loại kiểm tra hợp lệ.' },
  'Cán bộ kiểm tra không tồn tại, không đúng vai trò INSPECTOR hoặc đang bị khóa': { inspectorId: 'Cán bộ không còn đủ điều kiện. Vui lòng chọn cán bộ đang hoạt động.' },
  'Ngày dự kiến không được nằm trong quá khứ': { plannedDate: 'Ngày dự kiến không được nằm trong quá khứ.' },
  'Lịch kiểm tra định kỳ phải được báo trước tối thiểu 3 ngày làm việc (NĐ 105/2025 Điều 14)': { plannedDate: 'Lịch định kỳ phải được báo trước tối thiểu 3 ngày làm việc. Vui lòng chọn ngày khác.' },
  'Lịch kiểm tra định kỳ không được đặt vào cuối tuần hoặc ngày lễ': { plannedDate: 'Lịch định kỳ không được đặt vào cuối tuần hoặc ngày lễ.' },
};
export class ScheduleCreateError extends Error {
  constructor(public readonly code: SchedulesApiError['code'], public readonly uncertain: boolean,
    public readonly fields: ScheduleCreateErrors = {}, message?: string) {
    const contextual: Partial<Record<SchedulesApiError['code'], string>> = {
      BAD_REQUEST: 'Thông tin tạo lịch chưa hợp lệ hoặc chưa đáp ứng quy tắc nghiệp vụ. Vui lòng kiểm tra lại.',
      FORBIDDEN: 'Bạn không có quyền tạo lịch cho cơ sở này.',
      NOT_FOUND: 'Không tìm thấy cơ sở hoặc dữ liệu cần thiết. Vui lòng chọn lại.',
    };
    super(message ?? (uncertain
      ? 'Chưa xác nhận được kết quả tạo lịch. Hãy đóng cửa sổ và kiểm tra danh sách trước khi thử lại; lịch có thể đã được tạo.'
      : contextual[code] ?? new SchedulesApiError(code).message));
    this.name = 'ScheduleCreateError';
  }
}
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new SchedulesApiError('MALFORMED_RESPONSE');
  return value as Record<string, unknown>;
}
function responseError(error: unknown): ScheduleCreateError {
  const normalized = normalizeSchedulesError(error);
  const uncertain = ['TIMEOUT', 'NETWORK_ERROR', 'SERVER_ERROR', 'MALFORMED_RESPONSE', 'UNKNOWN', 'CANCELED'].includes(normalized.code);
  let fields: ScheduleCreateErrors = {};
  // Only known DTO/business messages are mapped; arbitrary server details are never rendered.
  if (normalized.code === 'BAD_REQUEST' && error && typeof error === 'object' && 'response' in error) {
    const response = error.response;
    if (response && typeof response === 'object' && 'data' in response) {
      const data = response.data;
      if (data && typeof data === 'object' && 'message' in data) {
        const messages = Array.isArray(data.message) ? data.message : [data.message];
        for (const value of messages) if (typeof value === 'string' && Object.prototype.hasOwnProperty.call(businessErrors, value)) fields = { ...fields, ...businessErrors[value] };
      }
    }
  }
  const message = Object.values(fields)[0] ?? (normalized.code === 'CONFLICT'
    ? 'Cơ sở đã có lịch kiểm tra chưa hoàn thành trong ngày này. Vui lòng kiểm tra danh sách hoặc chọn ngày khác.' : undefined);
  return new ScheduleCreateError(normalized.code, uncertain, fields, message);
}

export async function createSchedule(payload: CreateSchedulePayload, signal?: AbortSignal): Promise<CreatedSchedule> {
  const day = typeof payload.plannedDate === 'string' ? scheduleQueryDay(payload.plannedDate) : null;
  if (!day || !isScheduleDate(day) || !uuidV4.test(payload.facilityId) || !uuidV4.test(payload.inspectorId)
    || !isInspectionType(payload.inspectionType ?? '') || !isScheduleTimestamp(payload.plannedDate)
    || payload.plannedDate !== serializeSchedulePlannedDate(day)) {
    throw new ScheduleCreateError('BAD_REQUEST', false);
  }
  if (signal?.aborted) throw new ScheduleCreateError('CANCELED', false);
  const body = { facilityId: payload.facilityId, inspectorId: payload.inspectorId,
    plannedDate: payload.plannedDate, inspectionType: payload.inspectionType };
  try {
    const envelope = record(await apiClient.post<unknown, unknown>('/schedules', body, { signal }));
    if (signal?.aborted) throw new SchedulesApiError('CANCELED');
    if (envelope.success !== true || typeof envelope.message !== 'string') throw new SchedulesApiError('MALFORMED_RESPONSE');
    const data = record(envelope.data), schedule = parseSchedule(data);
    if (schedule.facilityId.toLowerCase() !== body.facilityId.toLowerCase()
      || schedule.inspectorId.toLowerCase() !== body.inspectorId.toLowerCase() || schedule.status !== 'PLANNED'
      || schedule.inspectionType !== body.inspectionType || Date.parse(schedule.plannedDate) !== Date.parse(body.plannedDate)
      || typeof data.recurrenceMonths !== 'number' || ![3, 6, 12].includes(data.recurrenceMonths)
      || typeof data.suggestedNextDate !== 'string' || !isScheduleTimestamp(data.suggestedNextDate)) throw new SchedulesApiError('MALFORMED_RESPONSE');
    return { ...schedule, recurrenceMonths: data.recurrenceMonths, suggestedNextDate: data.suggestedNextDate };
  } catch (error: unknown) { throw responseError(error); }
}
