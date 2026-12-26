import { apiClient } from '../../../services/apiClient';
import { useAuthStore } from '../../../stores/useAuthStore';
import { getFacilityById } from '../../facilities/facilities.api';
import type { AuditEntry, Inspection, Page, RegisterQuery, RegisterRow, ScheduleRow } from './pc03.api';

// G18-11A exposes schedules, reports and the administrative audit log separately.
async function allPages<T>(path: string, params: Record<string, string>, signal: AbortSignal) {
  const rows: T[] = [];
  let page = 1;
  for (;;) {
    const result = await apiClient.get<unknown, Page<T>>(path, { params: { ...params, limit: 100, page }, signal });
    rows.push(...result.data);
    if (page >= result.meta.totalPages) return rows;
    page++;
  }
}

type GeneralLog = {
  id: string; entityId: string; action: string; createdAt: string;
  user: { fullName: string; role: string } | null;
  beforeData: Record<string, unknown> | null; afterData: Record<string, unknown> | null;
};
const actionNames: Record<string, AuditEntry['action']> = {
  CREATE: 'CREATE', SAVE_DRAFT: 'SAVE_DRAFT', SUBMIT: 'SUBMIT', APPROVE: 'APPROVE', REJECT: 'REJECT',
  REVISE: 'REVISE', PRINT: 'PRINT', UPDATE_INSPECTION_DRAFT: 'SAVE_DRAFT', SUBMIT_INSPECTION: 'SUBMIT',
  APPROVE_INSPECTION: 'APPROVE', REJECT_INSPECTION: 'REJECT',
};
function canReadGeneralLog() {
  const role = useAuthStore.getState().user?.role;
  return role === 'ADMIN' || role === 'LEADER';
}
function editor(log?: GeneralLog) {
  return typeof log?.afterData?.actorName === 'string' ? log.afterData.actorName : log?.user?.fullName ?? null;
}
export async function legacyAudit(id: string, page: number, signal: AbortSignal) {
  if (!canReadGeneralLog()) throw new Error('Máy chủ hiện tại chỉ cung cấp nhật ký chung cho quản trị viên và lãnh đạo.');
  const logs = (await allPages<GeneralLog>('/audit-logs', { entity: 'INSPECTION' }, signal))
    .filter(l => l.entityId === id && actionNames[l.action]);
  const data: AuditEntry[] = logs.slice((page - 1) * 10, page * 10).map(log => {
    const after = log.afterData ?? {};
    const changes = Array.isArray(after.changes) ? after.changes : Object.keys(after)
      .filter(key => after[key] !== log.beforeData?.[key])
      .map(field => ({ field, before: log.beforeData?.[field] ?? null, after: after[field] }));
    return { id: log.id, actorName: editor(log) ?? 'Hệ thống', actorRole: String(after.actorRole ?? log.user?.role ?? ''),
      createdAt: log.createdAt, action: actionNames[log.action], note: String(after.note ?? after.reviewNote ?? '') || null, changes };
  });
  return { data, meta: { total: logs.length, totalPages: Math.ceil(logs.length / 10) } };
}

export async function legacyAssignees(signal: AbortSignal) {
  const people = await allPages<{ id: string; fullName: string; isActive: boolean }>('/users', { role: 'INSPECTOR' }, signal);
  return people.filter(p => p.isActive);
}

export async function legacyList(page: number, query: RegisterQuery, signal: AbortSignal,
  readReport: (schedule: ScheduleRow, signal: AbortSignal) => Promise<Inspection | null>) {
  const dates: Record<string, string> = {};
  if (query.fromDate) dates.fromDate = query.fromDate;
  if (query.toDate) dates.toDate = query.toDate;
  const schedules = await allPages<ScheduleRow>('/schedules', dates, signal);
  const needle = query.search.trim().toLocaleLowerCase('vi');
  const matches = schedules.filter(s => (s.facility.code + ' ' + s.facility.name).toLocaleLowerCase('vi').includes(needle))
    .sort((a, b) => b.plannedDate.localeCompare(a.plannedDate) || b.id.localeCompare(a.id));
  const start = (page - 1) * 20;
  const candidates = query.status ? matches : matches.slice(start, start + 20);
  let rows: RegisterRow[] = [];
  // Bound the number of by-schedule requests in flight when filtering by report status.
  for (let i = 0; i < candidates.length; i += 6) {
    const batch = await Promise.all(candidates.slice(i, i + 6).map(async s => {
      const report = await readReport(s, signal);
      return { ...s, facility: { ...s.facility, ward: s.facility.ward ?? '', district: s.facility.district ?? '' },
        lastEditedByName: null, inspection: report && { ...report, lastEditedByName: null } };
    }));
    rows.push(...batch.filter(r => !query.status || (r.inspection?.status ?? 'UNSTARTED') === query.status));
  }
  const total = query.status ? rows.length : matches.length;
  if (query.status) rows = rows.slice(start, start + 20);
  if (rows.length) {
    const rowsMissingWard = rows.filter(row => !row.facility.ward);
    const facilityIds = new Set(rowsMissingWard.map(row => row.facility.id));
    await Promise.all([...facilityIds].map(async id => {
      const facility = await getFacilityById(id, signal).catch(() => null);
      if (!facility) return;
      for (const row of rowsMissingWard) {
        if (row.facility.id === id) row.facility.ward = facility.data.ward;
      }
    }));
    signal.throwIfAborted();
    if (canReadGeneralLog()) {
      const [reports, scheduleLogs] = await Promise.all(['INSPECTION', 'INSPECTION_SCHEDULE'].map(entity =>
        allPages<GeneralLog>('/audit-logs', { entity }, signal)));
      for (const r of rows) {
        const log = r.inspection ? reports.find(l => l.entityId === r.inspection?.id && !['PRINT', 'REVISE'].includes(l.action)) :
          scheduleLogs.find(l => l.entityId === r.id);
        r.lastEditedByName = editor(log);
      }
    }
  }
  return { data: rows, meta: { total, totalPages: Math.ceil(total / 20) } };
}
