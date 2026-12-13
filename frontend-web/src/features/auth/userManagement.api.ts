import axios from 'axios';
import { apiClient } from '../../services/apiClient';
import type { ManagedUser } from './userManagement.types';

export type UserStatusFilter = 'ALL' | 'ACTIVE' | 'INACTIVE';
export interface ManagedUsersQuery {
  page: number;
  limit: number;
  search: string;
  role?: ManagedUser['role'];
  status: UserStatusFilter;
}
export interface ManagedUsersPage {
  data: ManagedUser[];
  meta: { page: number; limit: number; total: number; totalPages: number };
  counts: { active: number | null; inactive: number | null };
}
export class ManagedUsersError extends Error {
  constructor(message = 'Dữ liệu danh sách người dùng không đúng định dạng.', readonly retryable = true) {
    super(message);
    this.name = 'ManagedUsersError';
  }
}

const roles = new Set(['ADMIN', 'LEADER', 'INSPECTOR', 'OWNER']);
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ManagedUsersError();
  return value as Record<string, unknown>;
}
function user(value: unknown): ManagedUser {
  const item = record(value);
  if (typeof item.id !== 'string' || !item.id || typeof item.email !== 'string'
    || typeof item.fullName !== 'string' || typeof item.isActive !== 'boolean'
    || typeof item.role !== 'string' || !roles.has(item.role)
    || ['phone', 'areaCode', 'facilityId', 'lastLoginAt', 'createdAt'].some((key) =>
      item[key] !== undefined && item[key] !== null && typeof item[key] !== 'string')
    || (item.mustChangePassword !== undefined && item.mustChangePassword !== null
      && typeof item.mustChangePassword !== 'boolean')) throw new ManagedUsersError();
  return item as unknown as ManagedUser;
}
function summary(data: ManagedUser[]) {
  const active = data.filter((item) => item.isActive).length;
  return { active, inactive: data.length - active };
}
function parsePage(value: unknown, page: number, limit: number): ManagedUsersPage {
  const envelope = record(value), meta = record(envelope.meta);
  if (envelope.success !== true || typeof envelope.message !== 'string' || !Array.isArray(envelope.data)
    || !['page', 'limit', 'total', 'totalPages'].every((key) => Number.isSafeInteger(meta[key]))
    || meta.page !== page || meta.limit !== limit || (meta.total as number) < 0
    || meta.totalPages !== Math.ceil((meta.total as number) / limit)) throw new ManagedUsersError();
  const data = envelope.data.map(user), total = meta.total as number;
  if (data.length > limit || data.length > total || new Set(data.map((item) => item.id)).size !== data.length
    || (page > (meta.totalPages as number) && data.length > 0)) throw new ManagedUsersError();
  return {
    data, meta: { page, limit, total, totalPages: meta.totalPages as number },
    // The API has no aggregate active/inactive counts; never present page counts as global totals.
    counts: page === 1 && data.length === total ? summary(data) : { active: null, inactive: null },
  };
}
export function normalizeUserSearch(value: string): string {
  const trimmed = value.trim().normalize('NFC');
  return /^\+?[\d\s().-]+$/.test(trimmed) && /\d/.test(trimmed) ? trimmed.replace(/\D/g, '') : trimmed;
}
function filteredPage(data: ManagedUser[], query: ManagedUsersQuery): ManagedUsersPage {
  const filtered = data.filter((item) => query.status === 'ALL'
    || item.isActive === (query.status === 'ACTIVE'));
  const start = (query.page - 1) * query.limit;
  return {
    data: filtered.slice(start, start + query.limit),
    meta: { page: query.page, limit: query.limit, total: filtered.length, totalPages: Math.ceil(filtered.length / query.limit) },
    counts: summary(filtered),
  };
}
function canceled(signal: AbortSignal) {
  if (signal.aborted) throw new DOMException('Request canceled', 'AbortError');
}
export function normalizeManagedUsersError(error: unknown): ManagedUsersError {
  if (error instanceof ManagedUsersError) return error;
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    if (status === 401) return new ManagedUsersError('Phiên đăng nhập đã hết hạn.', false);
    if (status === 403) return new ManagedUsersError('Bạn không có quyền xem danh sách người dùng.', false);
    if (status === 400) return new ManagedUsersError('Bộ lọc người dùng không hợp lệ.', false);
    if (status === 429) return new ManagedUsersError('Có quá nhiều yêu cầu. Vui lòng thử lại sau.');
    if (status && status >= 500) return new ManagedUsersError('Hệ thống chưa thể tải danh sách người dùng. Vui lòng thử lại.');
    if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') return new ManagedUsersError('Tải danh sách quá thời gian chờ. Vui lòng thử lại.');
  }
  return new ManagedUsersError('Không thể tải danh sách người dùng. Vui lòng kiểm tra kết nối và thử lại.');
}
export async function getManagedUsers(query: ManagedUsersQuery, signal: AbortSignal): Promise<ManagedUsersPage> {
  if (!Number.isSafeInteger(query.page) || query.page < 1 || !Number.isSafeInteger(query.limit)
    || query.limit < 1 || query.limit > 100 || (query.role && !roles.has(query.role))) throw new ManagedUsersError('Bộ lọc người dùng không hợp lệ.', false);
  canceled(signal);
  // Preserve the existing explicit local fixture mode; it is never enabled in production.
  if (import.meta.env.DEV && import.meta.env.VITE_USER_MANAGEMENT_FIXTURE === 'pagination-23') {
    const path = './userManagement.pagination.fixture';
    const { paginationFixtureUsers } = await import(/* @vite-ignore */ path);
    canceled(signal);
    const search = query.search.toLocaleLowerCase('vi-VN');
    return filteredPage((paginationFixtureUsers as ManagedUser[]).filter((item) => (!query.role || item.role === query.role)
      && (!search || `${item.fullName} ${item.email} ${item.phone ?? ''}`.toLocaleLowerCase('vi-VN').includes(search))), query);
  }
  const params = { ...(query.search ? { search: query.search } : {}), ...(query.role ? { role: query.role } : {}) };
  const request = async (page: number, limit: number) => {
    canceled(signal);
    const response: unknown = await apiClient.get('/users', { params: { ...params, page, limit }, signal });
    canceled(signal);
    return parsePage(response, page, limit);
  };
  if (query.status === 'ALL') return request(query.page, query.limit);

  // QueryUsersDto has no isActive filter. Gather the complete server-filtered result before
  // applying the existing status filter, rather than filtering a single page or inventing a query.
  const first = await request(1, 100);
  const all = [...first.data];
  for (let page = 2; page <= first.meta.totalPages; page++) {
    const next = await request(page, 100);
    if (next.meta.total !== first.meta.total || next.meta.totalPages !== first.meta.totalPages) {
      throw new ManagedUsersError('Danh sách đã thay đổi khi tải. Vui lòng thử lại.');
    }
    all.push(...next.data);
  }
  if (all.length !== first.meta.total || new Set(all.map((item) => item.id)).size !== all.length) {
    throw new ManagedUsersError('Danh sách chưa được tải đầy đủ. Vui lòng thử lại.');
  }
  canceled(signal);
  return filteredPage(all, query);
}
