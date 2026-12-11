import axios from 'axios';
import { apiClient } from '../../services/apiClient';
import { scheduleQueryDay, serializeScheduleDateBoundary, isScheduleTimestamp } from './scheduleDates';
import { isInspectionType, isScheduleStatus } from './schedules.presentation';
import { INSPECTION_TYPES, type InspectionType, type Schedule, type SchedulesPage, type SchedulesQuery } from './schedules.types';

export type SchedulesErrorCode = 'BAD_REQUEST' | 'UNAUTHORIZED' | 'FORBIDDEN' | 'NOT_FOUND'
  | 'CONFLICT' | 'RATE_LIMITED' | 'SERVER_ERROR' | 'NETWORK_ERROR' | 'TIMEOUT' | 'MALFORMED_RESPONSE' | 'INCOMPLETE_DATA' | 'CANCELED' | 'UNKNOWN';
const messages: Record<SchedulesErrorCode, string> = {
  BAD_REQUEST: 'Bộ lọc không hợp lệ. Vui lòng kiểm tra trạng thái, loại kiểm tra và khoảng ngày.',
  UNAUTHORIZED: 'Phiên đăng nhập không còn hợp lệ. Vui lòng đăng nhập lại.',
  FORBIDDEN: 'Bạn không có quyền xem danh sách lịch kiểm tra này.',
  NOT_FOUND: 'Không tìm thấy danh sách lịch kiểm tra. Vui lòng thử lại sau.',
  CONFLICT: 'Dữ liệu lịch kiểm tra đã thay đổi. Vui lòng tải lại danh sách.',
  RATE_LIMITED: 'Có quá nhiều yêu cầu. Vui lòng đợi một lát rồi thử lại.',
  SERVER_ERROR: 'Hệ thống chưa thể tải lịch kiểm tra. Vui lòng thử lại sau.',
  NETWORK_ERROR: 'Không thể kết nối máy chủ. Vui lòng kiểm tra kết nối mạng.',
  TIMEOUT: 'Yêu cầu mất quá nhiều thời gian. Vui lòng thử lại.',
  MALFORMED_RESPONSE: 'Dữ liệu lịch kiểm tra không hợp lệ. Vui lòng tải lại hoặc liên hệ quản trị viên.',
  INCOMPLETE_DATA: 'Chưa thể xác minh dữ liệu lịch đầy đủ. Vui lòng thu hẹp khoảng ngày hoặc thử lại.',
  CANCELED: 'Yêu cầu đã được hủy.', UNKNOWN: 'Không thể tải lịch kiểm tra. Vui lòng thử lại.',
};
export class SchedulesApiError extends Error {
  constructor(public readonly code: SchedulesErrorCode) {
    super(messages[code]); this.name = 'SchedulesApiError';
  }
}
export function isSchedulesRequestCanceled(error: unknown): boolean {
  return error instanceof SchedulesApiError && error.code === 'CANCELED';
}
function malformed(): never { throw new SchedulesApiError('MALFORMED_RESPONSE'); }
function badQuery(): never { throw new SchedulesApiError('BAD_REQUEST'); }
function object(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return malformed();
  return value as Record<string, unknown>;
}
function text(value: unknown): string {
  return typeof value === 'string' && value.trim().length > 0 ? value : malformed();
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function id(value: unknown): string { return typeof value === 'string' && uuid.test(value) ? value : malformed(); }
function timestamp(value: unknown): string {
  return typeof value === 'string' && isScheduleTimestamp(value) ? value : malformed();
}
function integer(value: unknown, minimum: number): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum ? value : malformed();
}
function inspectionType(value: unknown): InspectionType {
  for (const type of INSPECTION_TYPES) if (value === type) return type;
  return malformed();
}
export function parseSchedule(value: unknown): Schedule {
  const row = object(value), facility = object(row.facility), inspector = object(row.inspector);
  const facilityId = id(row.facilityId), inspectorId = id(row.inspectorId);
  const nestedFacilityId = id(facility.id), nestedInspectorId = id(inspector.id);
  if (facilityId.toLowerCase() !== nestedFacilityId.toLowerCase()
    || inspectorId.toLowerCase() !== nestedInspectorId.toLowerCase()) return malformed();
  const status = row.status;
  if (typeof status !== 'string' || !isScheduleStatus(status)) return malformed();
  const riskLevel = facility.riskLevel;
  if (riskLevel !== 'LOW' && riskLevel !== 'MEDIUM' && riskLevel !== 'HIGH') return malformed();
  if (typeof facility.district !== 'string') return malformed();
  if (row.rescheduleNote !== null && typeof row.rescheduleNote !== 'string') return malformed();
  return {
    id: id(row.id), facilityId, inspectorId, status, inspectionType: inspectionType(row.inspectionType),
    plannedDate: timestamp(row.plannedDate), createdAt: timestamp(row.createdAt), updatedAt: timestamp(row.updatedAt),
    rescheduleNote: row.rescheduleNote,
    facility: { id: nestedFacilityId, code: text(facility.code), name: text(facility.name), district: facility.district, riskLevel },
    inspector: { id: nestedInspectorId, fullName: text(inspector.fullName) },
  };
}
function parsePage(value: unknown, query: SchedulesQuery): SchedulesPage {
  const envelope = object(value);
  if (envelope.success !== true || typeof envelope.message !== 'string' || !Array.isArray(envelope.data)) return malformed();
  const raw = object(envelope.meta);
  const meta = { page: integer(raw.page, 1), limit: integer(raw.limit, 1), total: integer(raw.total, 0), totalPages: integer(raw.totalPages, 0) };
  if (meta.limit > 100 || meta.page !== (query.page ?? 1) || meta.limit !== (query.limit ?? 20)
    || meta.totalPages !== Math.ceil(meta.total / meta.limit)) return malformed();
  const data = envelope.data.map(parseSchedule);
  if (data.length > meta.limit || data.length > meta.total || new Set(data.map((row) => row.id.toLowerCase())).size !== data.length) return malformed();
  if (meta.page > meta.totalPages && data.length > 0) return malformed();
  if (query.inspectionType && data.some((row) => row.inspectionType !== query.inspectionType)) return malformed();
  return { data, meta };
}
function buildParams(query: SchedulesQuery): Record<string, string | number> {
  const params: Record<string, string | number> = {};
  for (const [key, fallback, maximum] of [['page', 1, Number.MAX_SAFE_INTEGER], ['limit', 20, 100]] as const) {
    const value = query[key] ?? fallback;
    if (!Number.isSafeInteger(value) || value < 1 || value > maximum) return badQuery();
    params[key] = value;
  }
  if (query.status !== undefined) {
    if (!isScheduleStatus(query.status)) return badQuery();
    params.status = query.status;
  }
  if (query.inspectionType !== undefined) {
    if (!isInspectionType(query.inspectionType)) return badQuery();
    params.inspectionType = query.inspectionType;
  }
  for (const key of ['fromDate', 'toDate'] as const) {
    const value = query[key];
    if (value !== undefined) {
      const boundary = serializeScheduleDateBoundary(value, key === 'fromDate' ? 'from' : 'to');
      if (!boundary) return badQuery();
      params[key] = boundary;
    }
  }
  if (query.fromDate && query.toDate && (scheduleQueryDay(query.fromDate) ?? '') > (scheduleQueryDay(query.toDate) ?? '')) return badQuery();
  for (const key of ['facilityId', 'inspectorId'] as const) {
    const value = query[key];
    if (value !== undefined) { if (!uuidV4.test(value)) return badQuery(); params[key] = value; }
  }
  return params;
}
export function normalizeSchedulesError(error: unknown): SchedulesApiError {
  if (error instanceof SchedulesApiError) return error;
  if (axios.isCancel(error) || (error instanceof Error && error.name === 'AbortError')) return new SchedulesApiError('CANCELED');
  if (axios.isAxiosError(error)) {
    if (error.code === 'ERR_CANCELED') return new SchedulesApiError('CANCELED');
    const status = error.response?.status;
    if (status !== undefined) {
      const codes: Record<number, SchedulesErrorCode> = { 400: 'BAD_REQUEST', 401: 'UNAUTHORIZED', 403: 'FORBIDDEN', 404: 'NOT_FOUND', 409: 'CONFLICT', 429: 'RATE_LIMITED' };
      return new SchedulesApiError(codes[status] ?? (status >= 500 ? 'SERVER_ERROR' : 'UNKNOWN'));
    }
    if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') return new SchedulesApiError('TIMEOUT');
    if (error.code === 'ERR_NETWORK' || error.request) return new SchedulesApiError('NETWORK_ERROR');
  }
  return new SchedulesApiError('UNKNOWN');
}
export async function getSchedules(query: SchedulesQuery = {}, signal?: AbortSignal): Promise<SchedulesPage> {
  const params = buildParams(query);
  try {
    if (signal?.aborted) throw new SchedulesApiError('CANCELED');
    // Shared apiClient already removes AxiosResponse; the value here is the Backend envelope.
    const response: unknown = await apiClient.get<unknown, unknown>('/schedules', { params, signal });
    if (signal?.aborted) throw new SchedulesApiError('CANCELED');
    return parsePage(response, query);
  } catch (error: unknown) {
    throw signal?.aborted ? new SchedulesApiError('CANCELED') : normalizeSchedulesError(error);
  }
}
