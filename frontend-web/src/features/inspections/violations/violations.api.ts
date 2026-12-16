import axios from 'axios';
import { apiClient } from '../../../services/apiClient';
import { roleLabels, severityLabels, statusLabels } from './violations.types';
import type { Decision, Evidence, FacilityChoice, Page, RiskChange, Violation, ViolationDetail, ViolationFilters } from './violations.types';

export function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function member<T extends string>(value: unknown, labels: Record<T, unknown>): value is T {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(labels, value);
}
export function timestamp(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}
export function isFacility(v: unknown): v is FacilityChoice {
  return record(v) && typeof v.id === 'string' && typeof v.code === 'string' && typeof v.name === 'string';
}
const nullableText = (v: unknown): v is string | null => v === null || typeof v === 'string';
const isLevel = (v: unknown) => v === 'HIGH' || v === 'MEDIUM' || v === 'LOW';
export const isScore = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 100;
export { isLevel };

function isViolation(v: unknown): v is Violation {
  return record(v) && typeof v.id === 'string' && isFacility(v.facility) && typeof v.description === 'string'
    && nullableText(v.actionTaken) && nullableText(v.legalBasis) && nullableText(v.resolutionNote)
    && member(v.status, statusLabels) && member(v.severity, severityLabels)
    && timestamp(v.deadline) && timestamp(v.createdAt);
}
function isEvidence(v: unknown): v is Evidence {
  return record(v) && typeof v.id === 'string' && typeof v.fileName === 'string'
    && typeof v.fileSize === 'number' && Number.isSafeInteger(v.fileSize) && v.fileSize >= 0
    && typeof v.presignedUrl === 'string' && /^https?:\/\//i.test(v.presignedUrl)
    && typeof v.expiresInSeconds === 'number' && Number.isFinite(v.expiresInSeconds) && v.expiresInSeconds > 0
    && record(v.uploadedBy) && typeof v.uploadedBy.id === 'string' && typeof v.uploadedBy.fullName === 'string'
    && member(v.uploadedByRole, roleLabels) && timestamp(v.uploadedAt) && nullableText(v.note);
}
function isRisk(v: unknown): v is RiskChange {
  return record(v) && isScore(v.scoreBefore) && isScore(v.scoreAfter)
    && isLevel(v.riskLevel) && typeof v.overriddenPreserved === 'boolean';
}
export function malformed(): never { throw new Error('Dữ liệu máy chủ trả về không đúng định dạng.'); }
export function envelope(v: unknown) {
  if (!record(v) || v.success !== true || typeof v.message !== 'string' || !('data' in v)) return malformed();
  return v;
}
export function parsePage<T>(v: unknown, check: (item: unknown) => item is T): Page<T> {
  const { data, meta } = envelope(v);
  if (!Array.isArray(data) || !data.every(check) || !record(meta)) return malformed();
  const { page, limit, total, totalPages } = meta;
  const whole = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
  if (!whole(page) || !page || !whole(limit) || !limit || !whole(total) || !whole(totalPages)
    || totalPages !== Math.ceil(total / limit) || data.length > limit || data.length > total) return malformed();
  return { data, meta: { page, limit, total, totalPages } };
}
export async function getViolations(filters: ViolationFilters, signal: AbortSignal) {
  const params = { ...filters, status: filters.status || undefined, severity: filters.severity || undefined };
  return parsePage(await apiClient.get<unknown, unknown>('/violations', { params, signal }), isViolation);
}
export async function getDetail(id: string, signal: AbortSignal): Promise<ViolationDetail> {
  const { data } = envelope(await apiClient.get<unknown, unknown>(`/violations/${encodeURIComponent(id)}`, { signal }));
  if (!record(data) || !isViolation(data) || data.id !== id || !timestamp(data.createdAt)
    || !(data.resolvedAt === null || timestamp(data.resolvedAt)) || !nullableText(data.inspectionId)
    || !nullableText(data.resolutionNote) || !Array.isArray(data.evidences) || !data.evidences.every(isEvidence)) return malformed();
  return { ...data, inspectionId: data.inspectionId, createdAt: data.createdAt, resolvedAt: data.resolvedAt,
    resolutionNote: data.resolutionNote, evidences: data.evidences };
}
export async function uploadEvidence(id: string, file: File, note: string, signal?: AbortSignal) {
  const form = new FormData();
  form.append('file', file);
  if (note.trim()) form.append('note', note.trim());
  const response = await apiClient.post<unknown, unknown>(`/violations/${encodeURIComponent(id)}/evidences`, form, {
    headers: { 'Content-Type': 'multipart/form-data' }, signal,
  });
  const { data } = envelope(response);
  if (!record(data) || !record(data.evidence) || data.evidence.violationId !== id
    || !isEvidence(data.evidence) || !member(data.violationStatus, statusLabels)) return malformed();
  return data.evidence;
}
export async function verify(id: string, decision: Decision, reviewNote?: string) {
  const { data } = envelope(await apiClient.post<unknown, unknown>(`/violations/${encodeURIComponent(id)}/verify-resolve`, { decision, reviewNote }));
  if (!record(data) || !record(data.violation) || data.violation.id !== id) return malformed();
  if (decision === 'REJECTED' && data.violation.status === 'OPEN' && data.risk === null) return null;
  if (decision === 'APPROVED' && data.violation.status === 'RESOLVED' && isRisk(data.risk)) return data.risk;
  return malformed();
}
export function errorText(err: unknown): string {
  if (!axios.isAxiosError(err)) return err instanceof Error ? err.message : 'Không thể hoàn thành yêu cầu.';
  if (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT') return 'Máy chủ phản hồi quá chậm. Vui lòng thử lại.';
  if (!err.response) return 'Không thể kết nối đến máy chủ. Vui lòng kiểm tra kết nối mạng.';
  switch (err.response.status) {
    case 400: return 'Yêu cầu không hợp lệ. Vui lòng kiểm tra dữ liệu và trạng thái hiện tại.';
    case 401: return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
    case 403: return 'Bạn không có quyền thực hiện thao tác này.';
    case 404: return 'Không tìm thấy bản ghi trong phạm vi truy cập.';
    default: return 'Máy chủ chưa thể xử lý yêu cầu. Vui lòng thử lại.';
  }
}
