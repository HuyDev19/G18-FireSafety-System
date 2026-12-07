import { apiClient } from '../../services/apiClient';
import { getFacilities } from '../facilities/facilities.api';
import type { RiskLevelCode } from '../../types/pccc.types';
import { normalizeSchedulesError, SchedulesApiError } from './schedules.api';

export interface ScheduleChoice { id: string; label: string; description: string; eligible: boolean; riskLevel?: RiskLevelCode }
export interface ScheduleLookupQuery { search: string; page: number }
export interface ScheduleLookupPage { data: ScheduleChoice[]; meta: { page: number; total: number; totalPages: number; limit: number } }
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function malformed(): never { throw new SchedulesApiError('MALFORMED_RESPONSE'); }
function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : malformed();
}
function validQuery(query: ScheduleLookupQuery) {
  if (!Number.isSafeInteger(query.page) || query.page < 1 || typeof query.search !== 'string') throw new SchedulesApiError('BAD_REQUEST');
}
export async function getScheduleFacilities(query: ScheduleLookupQuery, signal?: AbortSignal): Promise<ScheduleLookupPage> {
  validQuery(query);
  const result = await getFacilities({ page: query.page, limit: 20, search: query.search.trim() || undefined }, signal);
  if (result.meta.page !== query.page || result.meta.limit !== 20 || new Set(result.data.map((row) => row.id)).size !== result.data.length) return malformed();
  const data = result.data.map((row) => {
    if (!uuid.test(row.id)) return malformed();
    return { id: row.id, label: row.name, description: `${row.code} · ${row.district || 'Chưa cập nhật địa bàn'}`, eligible: true, riskLevel: row.riskLevel };
  });
  return { data, meta: result.meta };
}
export async function getScheduleInspectors(query: ScheduleLookupQuery, signal?: AbortSignal): Promise<ScheduleLookupPage> {
  validQuery(query);
  try {
    if (signal?.aborted) throw new SchedulesApiError('CANCELED');
    const envelope = object(await apiClient.get<unknown, unknown>('/users', { params: {
      role: 'INSPECTOR', search: query.search.trim() || undefined, page: query.page, limit: 20,
    }, signal }));
    if (signal?.aborted) throw new SchedulesApiError('CANCELED');
    const meta = object(envelope.meta);
    if (envelope.success !== true || typeof envelope.message !== 'string' || !Array.isArray(envelope.data)
      || meta.page !== query.page || meta.limit !== 20 || typeof meta.total !== 'number' || !Number.isSafeInteger(meta.total)
      || meta.total < 0 || meta.totalPages !== Math.ceil(meta.total / 20) || envelope.data.length > 20 || envelope.data.length > meta.total) return malformed();
    const data = envelope.data.map((item): ScheduleChoice => {
      const row = object(item);
      if (typeof row.id !== 'string' || !uuid.test(row.id) || typeof row.fullName !== 'string' || !row.fullName.trim()
        || row.role !== 'INSPECTOR' || typeof row.isActive !== 'boolean') return malformed();
      // No email/phone or guessed area match is retained in selection data.
      return { id: row.id, label: row.fullName, description: row.isActive ? 'Đang hoạt động' : 'Đang khóa · Không thể phân công', eligible: row.isActive };
    });
    if (new Set(data.map((row) => row.id.toLowerCase())).size !== data.length || (query.page > Number(meta.totalPages) && data.length)) return malformed();
    return { data, meta: { page: query.page, limit: 20, total: meta.total, totalPages: Number(meta.totalPages) } };
  } catch (error: unknown) { throw normalizeSchedulesError(error); }
}
