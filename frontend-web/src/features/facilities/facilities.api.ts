import axios from 'axios';
import { parseFacilityRiskHistory } from './facilities.riskHistory.parser';
import { apiClient } from '../../services/apiClient';
import type {
  FacilitiesApiResult, FacilitiesErrorCode, FacilitiesPage, FacilitiesPagination, FacilitiesQuery,
  FacilityDetail, FacilityInspector, FacilityListItem, FacilityOwner, FacilityRecord,
  FacilityRiskAssessment, FacilityRiskHistory, FacilityType, JsonValue,
} from './facilities.types';

const errorMessages: Record<FacilitiesErrorCode, string> = {
  BAD_REQUEST: 'Thông tin truy vấn cơ sở không hợp lệ. Vui lòng kiểm tra bộ lọc.',
  UNAUTHORIZED: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.',
  FORBIDDEN: 'Bạn không có quyền truy cập dữ liệu cơ sở này.',
  NOT_FOUND: 'Không tìm thấy cơ sở hoặc cơ sở đã bị xóa.',
  RATE_LIMITED: 'Có quá nhiều yêu cầu. Vui lòng chờ một lúc rồi thử lại.',
  SERVER_ERROR: 'Máy chủ chưa thể xử lý yêu cầu. Vui lòng thử lại sau.',
  NETWORK_ERROR: 'Không thể kết nối máy chủ. Vui lòng kiểm tra kết nối và thử lại.',
  TIMEOUT: 'Yêu cầu đã hết thời gian chờ. Vui lòng thử lại.',
  CANCELED: 'Yêu cầu đã được hủy.',
  MALFORMED_RESPONSE: 'Dữ liệu cơ sở trả về không đúng định dạng. Vui lòng thử lại hoặc liên hệ quản trị viên.',
  API_ERROR: 'Không thể lấy dữ liệu cơ sở. Vui lòng thử lại.',
  UNKNOWN: 'Không thể hoàn tất yêu cầu cơ sở. Vui lòng thử lại.',
};

export class FacilitiesApiError extends Error {
  readonly code: FacilitiesErrorCode;
  readonly status?: number;

  constructor(code: FacilitiesErrorCode, status?: number) {
    super(errorMessages[code]);
    this.name = 'FacilitiesApiError';
    this.code = code;
    this.status = status;
  }
}

export function isFacilitiesRequestCanceled(error: unknown): boolean {
  return error instanceof FacilitiesApiError && error.code === 'CANCELED';
}

function malformed(): never { throw new FacilitiesApiError('MALFORMED_RESPONSE'); }
function badQuery(): never { throw new FacilitiesApiError('BAD_REQUEST'); }

function object(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return malformed();
  return value as Record<string, unknown>;
}

function text(value: unknown, nonEmpty = false): string {
  if (typeof value !== 'string' || (nonEmpty && value.trim().length === 0)) return malformed();
  return value;
}

function numeric(value: unknown, min = -Infinity, max = Infinity, integer = false): number {
  // Prisma Float/Int fields serialize as JSON numbers, not Decimal strings.
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max
    || (integer && !Number.isSafeInteger(value))) return malformed();
  return value;
}

function count(value: unknown): number { return numeric(value, 0, Infinity, true); }
function bool(value: unknown): boolean { return typeof value === 'boolean' ? value : malformed(); }
function nullable<T>(value: unknown, parse: (item: unknown) => T): T | null {
  return value === null ? null : parse(value);
}
function date(value: unknown): string {
  const result = text(value);
  if (!/^\d{4}-\d{2}-\d{2}T/.test(result) || !Number.isFinite(Date.parse(result))) return malformed();
  return result;
}
function riskLevel(value: unknown): FacilityRecord['riskLevel'] {
  return value === 'LOW' || value === 'MEDIUM' || value === 'HIGH' ? value : malformed();
}
function facilityStatus(value: unknown): FacilityRecord['status'] {
  return value === 'ACTIVE' || value === 'SUSPENDED' || value === 'CLOSED' ? value : malformed();
}
function array<T>(value: unknown, parse: (item: unknown) => T): T[] {
  return Array.isArray(value) ? value.map(parse) : malformed();
}
function json(value: unknown): JsonValue {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return numeric(value);
  if (Array.isArray(value)) return value.map(json);
  return Object.fromEntries(Object.entries(object(value)).map(([key, item]) => [key, json(item)]));
}

function parseFacilityType(value: unknown): FacilityType {
  const item = object(value);
  return {
    id: text(item.id, true), code: text(item.code, true), name: text(item.name, true),
    ...(item.baseRiskScore === undefined ? {} : { baseRiskScore: count(item.baseRiskScore) }),
    ...(item.inspectionIntervalDays === undefined ? {} : { inspectionIntervalDays: count(item.inspectionIntervalDays) }),
    ...(item.requiredEquipments === undefined ? {} : { requiredEquipments: json(item.requiredEquipments) }),
  };
}

function parseInspector(value: unknown): FacilityInspector {
  const item = object(value);
  return {
    id: text(item.id, true), fullName: text(item.fullName, true), email: text(item.email),
    ...(item.phone === undefined ? {} : { phone: nullable(item.phone, text) }),
    ...(item.areaCode === undefined ? {} : { areaCode: nullable(item.areaCode, text) }),
  };
}

function parseOwner(value: unknown): FacilityOwner {
  const item = object(value);
  return {
    id: text(item.id, true), fullName: text(item.fullName, true), email: text(item.email),
    phone: nullable(item.phone, text), isActive: bool(item.isActive),
  };
}

function parseFacility(value: unknown): FacilityRecord {
  const item = object(value);
  return {
    id: text(item.id, true), code: text(item.code, true), name: text(item.name, true),
    facilityTypeId: text(item.facilityTypeId, true), facilityTypeName: text(item.facilityTypeName, true),
    facilityType: parseFacilityType(item.facilityType),
    address: text(item.address), ward: text(item.ward), district: text(item.district), province: text(item.province),
    areaM2: numeric(item.areaM2, 0), floors: count(item.floors),
    builtYear: nullable(item.builtYear, (year) => numeric(year, 0, Infinity, true)),
    ownerName: text(item.ownerName), ownerPhone: text(item.ownerPhone), ownerEmail: nullable(item.ownerEmail, text),
    ownerUserId: nullable(item.ownerUserId, (id) => text(id, true)),
    assignedInspectorId: nullable(item.assignedInspectorId, (id) => text(id, true)),
    assignedInspector: nullable(item.assignedInspector, parseInspector),
    latitude: numeric(item.latitude, -90, 90), longitude: numeric(item.longitude, -180, 180),
    riskScore: numeric(item.riskScore, 0, 100, true), riskLevel: riskLevel(item.riskLevel),
    riskOverridden: bool(item.riskOverridden), status: facilityStatus(item.status),
    lastInspectedAt: nullable(item.lastInspectedAt, date), nextInspectionDue: nullable(item.nextInspectionDue, date),
    hasOpenViolation: bool(item.hasOpenViolation), createdAt: date(item.createdAt), updatedAt: date(item.updatedAt),
  };
}

function parseListItem(value: unknown): FacilityListItem {
  const item = object(value);
  return {
    ...parseFacility(item), openViolationCount: count(item.openViolationCount),
    equipmentCount: count(item.equipmentCount), incidentCount: count(item.incidentCount), documentCount: count(item.documentCount),
  };
}

function parseRiskAssessment(value: unknown): FacilityRiskAssessment {
  const item = object(value);
  return {
    id: text(item.id, true), facilityId: text(item.facilityId, true), score: numeric(item.score, 0, 100, true),
    riskLevel: riskLevel(item.riskLevel), breakdown: json(item.breakdown), isManual: bool(item.isManual),
    reason: nullable(item.reason, text), assessedBy: nullable(item.assessedBy, text), assessedAt: date(item.assessedAt),
  };
}

function parseDetail(value: unknown): FacilityDetail {
  const item = object(value);
  const counts = object(item.counts);
  return {
    ...parseFacility(item), ownerUser: nullable(item.ownerUser, parseOwner),
    counts: {
      equipments: count(counts.equipments), violations: count(counts.violations), incidents: count(counts.incidents),
      documents: count(counts.documents), schedules: count(counts.schedules),
    },
    ...(item.riskAssessments === undefined ? {} : { riskAssessments: array(item.riskAssessments, parseRiskAssessment) }),
  };
}

function envelope(value: unknown): Record<string, unknown> {
  const result = object(value);
  if (result.success === false) throw new FacilitiesApiError('API_ERROR');
  if (result.success !== true || typeof result.message !== 'string' || !Object.prototype.hasOwnProperty.call(result, 'data')) return malformed();
  return result;
}

function pagination(value: unknown): FacilitiesPagination {
  const item = object(value);
  const page = numeric(item.page, 1, Infinity, true);
  const limit = numeric(item.limit, 1, Infinity, true);
  const total = count(item.total);
  const totalPages = count(item.totalPages);
  if (totalPages !== Math.ceil(total / limit)) return malformed();
  return { page, limit, total, totalPages };
}

// Accept UUID shape without assuming a particular UUID version from Prisma.
const uuidPattern = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
function queryText(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') return badQuery();
  return value.trim().normalize('NFC') || undefined;
}
function positiveInteger(value: unknown, fallback: number): number {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) return badQuery();
  return value;
}

function buildParams(query: FacilitiesQuery): Record<string, string | number | boolean> {
  if (typeof query !== 'object' || query === null || Array.isArray(query)) return badQuery();
  const params: Record<string, string | number | boolean> = {
    page: positiveInteger(query.page, 1), limit: positiveInteger(query.limit, 20),
  };
  // Explicit allowlist also discards unexpected role/owner/sort fields at runtime.
  for (const field of ['search', 'district', 'ward', 'facilityTypeId', 'riskLevel', 'status'] as const) {
    const value = queryText(query[field]);
    if (value !== undefined) params[field] = value;
  }
  if (typeof params.facilityTypeId === 'string' && !uuidPattern.test(params.facilityTypeId)) return badQuery();
  if (params.riskLevel !== undefined && !['LOW', 'MEDIUM', 'HIGH'].includes(String(params.riskLevel))) return badQuery();
  if (params.status !== undefined && !['ACTIVE', 'SUSPENDED', 'CLOSED'].includes(String(params.status))) return badQuery();
  for (const field of ['hasOpenViolation', 'overdueInspection'] as const) {
    const value = query[field];
    if (value !== undefined && typeof value !== 'boolean') return badQuery();
    // Backend implements these as true-only filters. Never send the string "false".
    if (value === true) params[field] = true;
  }
  return params;
}

function httpError(status: number): FacilitiesApiError {
  const codes: Partial<Record<number, FacilitiesErrorCode>> = {
    400: 'BAD_REQUEST', 401: 'UNAUTHORIZED', 403: 'FORBIDDEN', 404: 'NOT_FOUND', 429: 'RATE_LIMITED',
  };
  return new FacilitiesApiError(codes[status] ?? (status >= 500 ? 'SERVER_ERROR' : 'API_ERROR'), status);
}
function normalizeError(error: unknown): FacilitiesApiError {
  if (error instanceof FacilitiesApiError) return error;
  if (axios.isCancel(error) || (error instanceof Error && error.name === 'AbortError')) return new FacilitiesApiError('CANCELED');
  if (axios.isAxiosError(error)) {
    if (error.code === 'ERR_CANCELED') return new FacilitiesApiError('CANCELED');
    if (error.response) return httpError(error.response.status);
    if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') return new FacilitiesApiError('TIMEOUT');
    if (error.code === 'ERR_NETWORK' || error.request) return new FacilitiesApiError('NETWORK_ERROR');
  }
  // Do not forward server diagnostics, Axios config, credentials or raw exception messages.
  return new FacilitiesApiError('UNKNOWN');
}

async function request<T>(path: string, parse: (response: unknown) => T, signal?: AbortSignal,
  params?: Record<string, string | number | boolean>): Promise<T> {
  try {
    if (signal?.aborted) throw new FacilitiesApiError('CANCELED');
    // Shared interceptor already unwraps AxiosResponse; this is the Backend envelope.
    const response: unknown = await apiClient.get<unknown, unknown>(path, { params, signal });
    if (signal?.aborted) throw new FacilitiesApiError('CANCELED');
    return parse(response);
  } catch (error) {
    throw signal?.aborted ? new FacilitiesApiError('CANCELED') : normalizeError(error);
  }
}

export async function getFacilities(query: FacilitiesQuery = {}, signal?: AbortSignal): Promise<FacilitiesPage> {
  const params = buildParams(query);
  return request('/facilities', (response) => {
    const result = envelope(response);
    const data = array(result.data, parseListItem);
    const meta = pagination(result.meta);
    if (data.length > meta.limit || data.length > meta.total) return malformed();
    return { data, meta };
  }, signal, params);
}

export async function getFacilityTypes(signal?: AbortSignal): Promise<FacilitiesApiResult<FacilityType[]>> {
  return request('/facilities/types', (response) => ({ data: array(envelope(response).data, parseFacilityType) }), signal);
}

export async function getFacilityById(id: string, signal?: AbortSignal): Promise<FacilitiesApiResult<FacilityDetail>> {
  if (typeof id !== 'string' || !uuidPattern.test(id.trim())) return badQuery();
  const facilityId = id.trim();
  return request(`/facilities/${encodeURIComponent(facilityId)}`, (response) => {
    const data = parseDetail(envelope(response).data);
    if (data.id.toLowerCase() !== facilityId.toLowerCase()) return malformed();
    return { data };
  }, signal);
}

export async function getFacilityRiskHistory(
  id: string, signal?: AbortSignal,
): Promise<FacilitiesApiResult<FacilityRiskHistory[]>> {
  if (typeof id !== 'string' || !uuidPattern.test(id.trim())) return badQuery();
  const facilityId = id.trim();
  return request(`/facilities/${encodeURIComponent(facilityId)}/risk-history`, (response) => {
    const result = envelope(response);
    try {
      return { data: parseFacilityRiskHistory(result.data, facilityId) };
    } catch {
      return malformed();
    }
  }, signal);
}
