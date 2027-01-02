import axios from 'axios';
import { apiClient } from '../../services/apiClient';
import type { Inspection } from '../inspections/pc03/pc03.api';

export type FacilityInspection = Pick<Inspection, 'id' | 'status' | 'score' | 'startedAt'
  | 'finishedAt' | 'remediationDeadline' | 'pdfHash'> & {
  facilityId: string; scheduleId: string; result: string; approvedAt: string | null; createdAt: string;
  inspector: { id: string; fullName: string }; approvedBy: { id: string; fullName: string } | null;
};
export interface FacilityInspectionsPage {
  data: FacilityInspection[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}
const messages = {
  BAD_REQUEST: 'Mã cơ sở hoặc trang biên bản không hợp lệ.',
  UNAUTHORIZED: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
  FORBIDDEN: 'Bạn không có quyền xem biên bản của cơ sở này.',
  NOT_FOUND: 'Không tìm thấy cơ sở hoặc cơ sở đã bị xóa.',
  RATE_LIMITED: 'Có quá nhiều yêu cầu. Vui lòng thử lại sau.',
  SERVER_ERROR: 'Chưa thể tải biên bản kiểm tra. Vui lòng thử lại.',
  NETWORK_ERROR: 'Không thể kết nối máy chủ. Vui lòng kiểm tra kết nối và thử lại.',
  TIMEOUT: 'Tải biên bản quá thời gian chờ. Vui lòng thử lại.',
  MALFORMED_RESPONSE: 'Dữ liệu biên bản không hợp lệ. Vui lòng tải lại.',
  CANCELED: 'Yêu cầu đã được hủy.',
};
export class FacilityInspectionsError extends Error {
  constructor(readonly code: keyof typeof messages) { super(messages[code]); }
}
export function normalizeInspectionsError(error: unknown): FacilityInspectionsError {
  if (error instanceof FacilityInspectionsError) return error;
  if (axios.isCancel(error)) return new FacilityInspectionsError('CANCELED');
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    if (status === 400) return new FacilityInspectionsError('BAD_REQUEST');
    if (status === 401) return new FacilityInspectionsError('UNAUTHORIZED');
    if (status === 403) return new FacilityInspectionsError('FORBIDDEN');
    if (status === 404) return new FacilityInspectionsError('NOT_FOUND');
    if (status === 429) return new FacilityInspectionsError('RATE_LIMITED');
    if (status && status >= 500) return new FacilityInspectionsError('SERVER_ERROR');
    if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') return new FacilityInspectionsError('TIMEOUT');
  }
  return new FacilityInspectionsError('NETWORK_ERROR');
}
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
function invalid(): never { throw new FacilityInspectionsError('MALFORMED_RESPONSE'); }
function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : invalid();
}
function text(value: unknown): string { return typeof value === 'string' ? value : invalid(); }
function id(value: unknown): string { const result = text(value); return uuid.test(result) ? result : invalid(); }
function date(value: unknown): string {
  const result = text(value);
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/.exec(result);
  if (!match || !Number.isFinite(Date.parse(result))) return invalid();
  const [year, month, day, hour, minute, second] = match.slice(1, 7).map(Number);
  const calendar = new Date(0);
  calendar.setUTCFullYear(year, month - 1, day);
  if (calendar.getUTCFullYear() !== year || calendar.getUTCMonth() !== month - 1
    || calendar.getUTCDate() !== day || hour > 23 || minute > 59 || second > 59) return invalid();
  return result;
}
function nullableDate(value: unknown): string | null { return value === null ? null : date(value); }
function person(value: unknown) { const row = record(value); return { id: id(row.id), fullName: text(row.fullName) }; }
function parseRow(value: unknown, facilityId: string, owner: boolean): FacilityInspection {
  const row = record(value);
  const rowId = id(row.id), rowFacilityId = id(row.facilityId);
  if (rowFacilityId.toLowerCase() !== facilityId.toLowerCase()
    || !['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED'].includes(text(row.status))
    || (owner && row.status !== 'APPROVED') || typeof row.score !== 'number' || !Number.isFinite(row.score)) invalid();
  return {
    id: rowId, facilityId: rowFacilityId, scheduleId: id(row.scheduleId),
    status: row.status as FacilityInspection['status'], result: text(row.result), score: row.score as number,
    startedAt: date(row.startedAt), finishedAt: nullableDate(row.finishedAt),
    approvedAt: nullableDate(row.approvedAt), remediationDeadline: nullableDate(row.remediationDeadline),
    createdAt: date(row.createdAt), pdfHash: row.pdfHash === null ? null : text(row.pdfHash),
    inspector: person(row.inspector), approvedBy: row.approvedBy === null ? null : person(row.approvedBy),
  };
}
/** GET only. The shared interceptor unwraps AxiosResponse, leaving { success, message, data, meta }. */
export async function getFacilityInspections(facilityId: string, page: number, owner: boolean,
  signal: AbortSignal): Promise<FacilityInspectionsPage> {
  if (!uuid.test(facilityId) || !Number.isSafeInteger(page) || page < 1) throw new FacilityInspectionsError('BAD_REQUEST');
  try {
    const response = record(await apiClient.get<unknown, unknown>('/inspections', {
      params: { facilityId, page, limit: 20 }, signal,
    }));
    if (signal.aborted) throw new FacilityInspectionsError('CANCELED');
    const meta = record(response.meta);
    if (response.success !== true || typeof response.message !== 'string' || !Array.isArray(response.data)
      || !['page', 'limit', 'total', 'totalPages'].every((key) => Number.isSafeInteger(meta[key]))
      || meta.page !== page || meta.limit !== 20 || (meta.total as number) < 0
      || meta.totalPages !== Math.ceil((meta.total as number) / 20)) invalid();
    const data = response.data.map((row: unknown) => parseRow(row, facilityId, owner));
    if (data.length > Math.max(0, Math.min(20, (meta.total as number) - (page - 1) * 20)) || new Set(data.map((row) => row.id)).size !== data.length
      || (page > (meta.totalPages as number) && data.length > 0)) invalid();
    return { data, meta: { page, limit: 20, total: meta.total as number, totalPages: meta.totalPages as number } };
  } catch (error) {
    throw signal.aborted ? new FacilityInspectionsError('CANCELED') : normalizeInspectionsError(error);
  }
}
