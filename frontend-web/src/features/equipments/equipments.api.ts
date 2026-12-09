import axios from 'axios';
import { apiClient } from '../../services/apiClient';
import { parseEquipmentComplianceResponse } from './equipmentCompliance.parser';
import {
  EQUIPMENT_CONDITIONS,
  EQUIPMENT_EXPIRY_STATUSES,
} from './equipments.types';
import type {
  Equipment,
  EquipmentCondition,
  EquipmentCompliance,
  EquipmentErrorCode,
  EquipmentExpiryStatus,
  EquipmentPage,
  EquipmentQuery,
  FacilityEquipmentQuery,
} from './equipments.types';

const errorMessages: Record<EquipmentErrorCode, string> = {
  BAD_REQUEST: 'Bộ lọc thiết bị không hợp lệ. Vui lòng kiểm tra lại.',
  UNAUTHORIZED: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.',
  FORBIDDEN: 'Bạn không có quyền truy cập danh sách thiết bị này.',
  NOT_FOUND: 'Không tìm thấy cơ sở hoặc danh sách thiết bị.',
  RATE_LIMITED: 'Có quá nhiều yêu cầu. Vui lòng chờ một lúc rồi thử lại.',
  SERVER_ERROR: 'Máy chủ chưa thể xử lý yêu cầu. Vui lòng thử lại sau.',
  NETWORK_ERROR: 'Không thể kết nối máy chủ. Vui lòng kiểm tra kết nối và thử lại.',
  TIMEOUT: 'Yêu cầu đã hết thời gian chờ. Vui lòng thử lại.',
  CANCELED: 'Yêu cầu đã được hủy.',
  MALFORMED_RESPONSE: 'Dữ liệu thiết bị trả về không đúng định dạng.',
  API_ERROR: 'Không thể lấy danh sách thiết bị. Vui lòng thử lại.',
  UNKNOWN: 'Không thể hoàn tất yêu cầu thiết bị. Vui lòng thử lại.',
};

export class EquipmentApiError extends Error {
  readonly code: EquipmentErrorCode;
  readonly status?: number;

  constructor(code: EquipmentErrorCode, status?: number) {
    super(errorMessages[code]);
    this.name = 'EquipmentApiError';
    this.code = code;
    this.status = status;
  }
}

export function isEquipmentRequestCanceled(error: unknown): boolean {
  return error instanceof EquipmentApiError && error.code === 'CANCELED';
}

function malformed(): never { throw new EquipmentApiError('MALFORMED_RESPONSE'); }
function badQuery(): never { throw new EquipmentApiError('BAD_REQUEST'); }

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return malformed();
  return value as Record<string, unknown>;
}

function text(value: unknown, nonEmpty = false): string {
  if (typeof value !== 'string' || (nonEmpty && value.trim().length === 0)) return malformed();
  return value;
}

function numeric(value: unknown, minimum = -Infinity, integer = false): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum
    || (integer && !Number.isSafeInteger(value))) return malformed();
  return value;
}

function bool(value: unknown): boolean {
  return typeof value === 'boolean' ? value : malformed();
}

function isoDate(value: unknown): string {
  const result = text(value);
  if (!/^\d{4}-\d{2}-\d{2}T/.test(result) || !Number.isFinite(Date.parse(result))) return malformed();
  return result;
}

function nullableDate(value: unknown): string | null {
  return value === null ? null : isoDate(value);
}

function nullableText(value: unknown): string | null {
  return value === null ? null : text(value);
}

const uuidPattern = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

function uuid(value: unknown): string {
  return typeof value === 'string' && uuidPattern.test(value) ? value : malformed();
}

function condition(value: unknown): EquipmentCondition {
  return EQUIPMENT_CONDITIONS.find((item) => item === value) ?? malformed();
}

function expiryStatus(value: unknown): EquipmentExpiryStatus {
  return EQUIPMENT_EXPIRY_STATUSES.find((item) => item === value) ?? malformed();
}

function parseFacility(value: unknown): Equipment['facility'] {
  const item = record(value);
  return {
    id: uuid(item.id),
    code: text(item.code, true),
    name: text(item.name, true),
    district: text(item.district),
  };
}

export function parseEquipment(value: unknown, requireFacility = false): Equipment {
  const item = record(value);
  const facility = item.facility === undefined ? undefined : parseFacility(item.facility);
  if (requireFacility && !facility) return malformed();

  const parsedExpiryStatus = expiryStatus(item.expiryStatus);
  const isExpired = bool(item.isExpired);
  const isExpiringSoon = bool(item.isExpiringSoon);
  if (isExpired !== (parsedExpiryStatus === 'EXPIRED')
    || isExpiringSoon !== (parsedExpiryStatus === 'EXPIRING_SOON')) return malformed();

  return {
    id: uuid(item.id),
    facilityId: uuid(item.facilityId),
    categoryCode: text(item.categoryCode, true),
    name: text(item.name, true),
    brandModel: nullableText(item.brandModel),
    serialNo: nullableText(item.serialNo),
    quantity: numeric(item.quantity, 1, true),
    locationNote: text(item.locationNote),
    installedAt: nullableDate(item.installedAt),
    lastInspectedAt: nullableDate(item.lastInspectedAt),
    expiresAt: isoDate(item.expiresAt),
    condition: condition(item.condition),
    qrCode: nullableText(item.qrCode),
    createdAt: isoDate(item.createdAt),
    updatedAt: isoDate(item.updatedAt),
    expiryStatus: parsedExpiryStatus,
    daysUntilExpiry: numeric(item.daysUntilExpiry, -Infinity, true),
    isExpired,
    isExpiringSoon,
    isOperational: bool(item.isOperational),
    ...(facility ? { facility } : {}),
  };
}

function pagination(value: unknown, query: EquipmentQuery) {
  const item = record(value);
  const page = numeric(item.page, 1, true);
  const limit = numeric(item.limit, 1, true);
  const total = numeric(item.total, 0, true);
  const totalPages = numeric(item.totalPages, 0, true);
  if (limit > 100 || page !== (query.page ?? 1) || limit !== (query.limit ?? 20)
    || totalPages !== Math.ceil(total / limit)) return malformed();
  return { page, limit, total, totalPages };
}

export function parseEquipmentPage(
  value: unknown,
  query: EquipmentQuery,
  requireFacility = false,
  expectedFacilityId?: string,
): EquipmentPage {
  const envelope = record(value);
  if (envelope.success === false) throw new EquipmentApiError('API_ERROR');
  if (envelope.success !== true || typeof envelope.message !== 'string'
    || !Object.prototype.hasOwnProperty.call(envelope, 'data')
    || !Array.isArray(envelope.data)) return malformed();
  const meta = pagination(envelope.meta, query);
  const data = envelope.data.map((item) => parseEquipment(item, requireFacility));
  if (data.length > meta.limit || data.length > meta.total
    || new Set(data.map((item) => item.id.toLowerCase())).size !== data.length
    || data.some((item) => item.facility
      && item.facility.id.toLowerCase() !== item.facilityId.toLowerCase())
    || (expectedFacilityId && data.some((item) => item.facilityId.toLowerCase() !== expectedFacilityId.toLowerCase()))) {
    return malformed();
  }
  return { data, meta };
}

function positiveInteger(value: unknown, fallback: number, maximum = Number.MAX_SAFE_INTEGER): number {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > maximum) return badQuery();
  return value;
}

function optionalBoolean(value: unknown, key: string, params: Record<string, string | number | boolean>) {
  if (value === undefined) return;
  if (typeof value !== 'boolean') return badQuery();
  params[key] = value;
}

function buildParams(query: EquipmentQuery | FacilityEquipmentQuery): Record<string, string | number | boolean> {
  if (typeof query !== 'object' || query === null || Array.isArray(query)) return badQuery();
  const params: Record<string, string | number | boolean> = {
    page: positiveInteger(query.page, 1),
    limit: positiveInteger(query.limit, 20, 100),
  };
  if (query.search !== undefined) {
    if (typeof query.search !== 'string') return badQuery();
    const search = query.search.trim().normalize('NFC');
    if (search) params.search = search;
  }
  if ('facilityId' in query && query.facilityId !== undefined) {
    if (typeof query.facilityId !== 'string' || !uuidPattern.test(query.facilityId)) return badQuery();
    params.facilityId = query.facilityId;
  }
  if (query.condition !== undefined) {
    if (!EQUIPMENT_CONDITIONS.includes(query.condition)) return badQuery();
    params.condition = query.condition;
  }
  if (query.expiringWithinDays !== undefined) {
    if (!Number.isSafeInteger(query.expiringWithinDays) || query.expiringWithinDays < 0 || query.expiringWithinDays > 3650) return badQuery();
    params.expiringWithinDays = query.expiringWithinDays;
  }
  if (query.expiryStatus !== undefined) {
    if (!EQUIPMENT_EXPIRY_STATUSES.includes(query.expiryStatus)) return badQuery();
    params.expiryStatus = query.expiryStatus;
  }
  optionalBoolean(query.includeExpired, 'includeExpired', params);
  optionalBoolean(query.expiredOnly, 'expiredOnly', params);
  return params;
}

function httpError(status: number): EquipmentApiError {
  const codes: Partial<Record<number, EquipmentErrorCode>> = {
    400: 'BAD_REQUEST',
    401: 'UNAUTHORIZED',
    403: 'FORBIDDEN',
    404: 'NOT_FOUND',
    429: 'RATE_LIMITED',
  };
  return new EquipmentApiError(codes[status] ?? (status >= 500 ? 'SERVER_ERROR' : 'API_ERROR'), status);
}

function normalizeError(error: unknown): EquipmentApiError {
  if (error instanceof EquipmentApiError) return error;
  if (error instanceof Error && error.name === 'MalformedEquipmentComplianceResponseError') {
    return new EquipmentApiError('MALFORMED_RESPONSE');
  }
  if (error instanceof Error && error.name === 'EquipmentComplianceRequestError') {
    return new EquipmentApiError('API_ERROR');
  }
  if (axios.isCancel(error) || (error instanceof Error && error.name === 'AbortError')) return new EquipmentApiError('CANCELED');
  if (axios.isAxiosError(error)) {
    if (error.code === 'ERR_CANCELED') return new EquipmentApiError('CANCELED');
    if (error.response) return httpError(error.response.status);
    if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') return new EquipmentApiError('TIMEOUT');
    if (error.code === 'ERR_NETWORK' || error.request) return new EquipmentApiError('NETWORK_ERROR');
  }
  return new EquipmentApiError('UNKNOWN');
}

async function request(path: string, query: EquipmentQuery | FacilityEquipmentQuery, signal?: AbortSignal,
  requireFacility = false, expectedFacilityId?: string): Promise<EquipmentPage> {
  const params = buildParams(query);
  try {
    if (signal?.aborted) throw new EquipmentApiError('CANCELED');
    const response: unknown = await apiClient.get<unknown, unknown>(path, { params, signal });
    if (signal?.aborted) throw new EquipmentApiError('CANCELED');
    return parseEquipmentPage(response, query, requireFacility, expectedFacilityId);
  } catch (error: unknown) {
    throw signal?.aborted ? new EquipmentApiError('CANCELED') : normalizeError(error);
  }
}

export function getEquipments(query: EquipmentQuery = {}, signal?: AbortSignal): Promise<EquipmentPage> {
  return request('/equipments', query, signal, true);
}

export function getEquipmentsByFacility(
  facilityId: string,
  query: FacilityEquipmentQuery = {},
  signal?: AbortSignal,
): Promise<EquipmentPage> {
  if (!uuidPattern.test(facilityId)) return Promise.reject(new EquipmentApiError('BAD_REQUEST'));
  return request(`/facilities/${encodeURIComponent(facilityId)}/equipments`, query, signal, false, facilityId);
}

export async function getEquipmentComplianceByFacility(
  facilityId: string,
  signal?: AbortSignal,
): Promise<EquipmentCompliance> {
  if (!uuidPattern.test(facilityId)) throw new EquipmentApiError('BAD_REQUEST');
  try {
    if (signal?.aborted) throw new EquipmentApiError('CANCELED');
    const response: unknown = await apiClient.get<unknown, unknown>(
      `/facilities/${encodeURIComponent(facilityId)}/equipments/compliance`,
      { signal },
    );
    if (signal?.aborted) throw new EquipmentApiError('CANCELED');
    return parseEquipmentComplianceResponse(response, facilityId, (value) => parseEquipment(value));
  } catch (error: unknown) {
    throw signal?.aborted ? new EquipmentApiError('CANCELED') : normalizeError(error);
  }
}
