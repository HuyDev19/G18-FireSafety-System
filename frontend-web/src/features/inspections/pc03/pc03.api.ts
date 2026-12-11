import axios from 'axios';
import { apiClient } from '../../../services/apiClient';
import type { ApiResponse, RiskLevelCode } from '../../../types/pccc.types';
import type { Result } from './constants';
import { FacilitiesApiError, getFacilityById } from '../../facilities/facilities.api';
import { legacyAssignees, legacyAudit, legacyList } from './legacyRegister';

export type Criterion = {
  id: string; groupName: string; content: string; isMandatory: boolean; facilityTypeId?: string | null;
};
type Pc03FacilityDetails = { facilityTypeId: string; address: string; ward: string; ownerName: string };
export type ScheduleRow = {
  id: string; plannedDate: string; updatedAt: string; status: 'PLANNED' | 'IN_PROGRESS' | 'OVERDUE' | 'COMPLETED' | 'CANCELLED';
  facility: { id: string; name: string; code: string; district?: string } & Partial<Pc03FacilityDetails>;
  inspector: { id: string; fullName: string };
};
export type Schedule = ScheduleRow & {
  facility: Pc03FacilityDetails & { district: string };
};
type Assessment = { criteriaId: string; result: Result; note: string | null; imageUrls: string[] };
export type SaveDraft = {
  attendees: string[]; representativeName: string; representativeTitle: string;
  parentAgencyName: string; inspectingAgencyName: string; facilityStatement: string;
  previousRemedyResult: string; conclusion: string; recommendation: string;
  finishedAt?: string; remediationDeadline?: string; items: Assessment[];
};
export type Inspection = {
  id: string; updatedAt: string; status: 'DRAFT' | 'SUBMITTED' | 'REJECTED' | 'APPROVED';
  previousVersion?: { scheduleId: string } | null; nextVersion?: { scheduleId: string } | null;
  score: number; result: 'PASSED' | 'CONDITIONAL' | 'FAILED';
  pdfHash: string | null; reviewNote: string | null; startedAt: string; submittedAt: string | null;
  attendees: string[]; representativeName: string | null; representativeTitle: string | null;
  parentAgencyName: string | null; inspectingAgencyName: string | null; facilityStatement: string | null;
  previousRemedyResult: string | null; conclusion: string | null; recommendation: string | null;
  finishedAt: string | null; remediationDeadline: string | null;
  items: (Assessment & { criteria: Criterion })[];
};
export type Decision = 'APPROVED' | 'REJECTED';
export type RiskChange = { scoreBefore: number; scoreAfter: number; riskLevel: RiskLevelCode };
export type InspectionContext = { schedule: Schedule; criteria: Criterion[]; report: Inspection | null };

function get<T>(path: string, signal?: AbortSignal) {
  return apiClient.get<unknown, ApiResponse<T>>(path, { signal }).then(response => response.data);
}

export function missingEndpoint(error: unknown) {
  if (!axios.isAxiosError(error)) return false;
  const status = error.response?.status;
  const message = String(error.response?.data?.message ?? '');
  return (status === 404 && /^Cannot (GET|POST) /i.test(message)) || (status === 400 && /uuid is expected/i.test(message));
}

export function isOfflineError(error: unknown) {
  return (axios.isAxiosError(error) && !error.response && !axios.isCancel(error))
    || (error instanceof Error && 'code' in error && ['NETWORK_ERROR', 'TIMEOUT'].includes(String(error.code)));
}

export function errorMessage(error: unknown) {
  if (isOfflineError(error)) return 'Không thể kết nối máy chủ. Vui lòng thử lại khi có mạng.';
  if (axios.isAxiosError(error)) {
    const message = error.response?.data?.message;
    if (error.response && error.response.status < 500 && typeof message === 'string') return message;
    return 'Máy chủ chưa thể xử lý yêu cầu. Vui lòng thử lại.';
  }
  return error instanceof Error ? error.message : 'Không thể hoàn tất thao tác.';
}

export function listSchedules(page: number, signal: AbortSignal) {
  return apiClient.get<unknown, ApiResponse<ScheduleRow[]> & { meta: { totalPages: number } }>(
    '/schedules', { params: { page, limit: 20 }, signal },
  );
}

export function getReport(scheduleId: string, signal?: AbortSignal) {
  return get<Inspection>('/inspections/by-schedule/' + scheduleId, signal).catch(error => {
    if (axios.isAxiosError(error) && error.response?.status === 404) return null;
    throw error;
  });
}

export function getCriteria(signal: AbortSignal) {
  return get<Criterion[]>('/inspections/criteria', signal);
}

function hasPc03FacilityDetails(facility: ScheduleRow['facility']): facility is ScheduleRow['facility'] & Pc03FacilityDetails {
  return !!facility.facilityTypeId && facility.address !== undefined && facility.ward !== undefined && facility.ownerName !== undefined;
}

export async function getContext(scheduleId: string, signal: AbortSignal): Promise<InspectionContext> {
  const [context, allCriteria] = await Promise.all([
    get<Pick<InspectionContext, 'schedule' | 'report'>>('/inspections/schedules/' + scheduleId, signal).catch(async error => {
      if (!missingEndpoint(error)) throw error;
      const [row, report] = await Promise.all([get<ScheduleRow>('/schedules/' + scheduleId, signal), getReport(scheduleId, signal)]);
      if (hasPc03FacilityDetails(row.facility)) {
        return { schedule: { ...row, facility: { ...row.facility, district: row.facility.district ?? '' } }, report };
      }
      const { data: f } = await getFacilityById(row.facility.id, signal).catch((error: unknown) => {
        if ((axios.isAxiosError(error) && error.response?.status === 403)
          || (error instanceof FacilitiesApiError && error.status === 403)) {
          throw new Error('Máy chủ chưa trả đủ thông tin cơ sở trong lịch kiểm tra. Vui lòng liên hệ quản trị viên cập nhật API.');
        }
        throw error;
      });
      return { schedule: { ...row, facility: { ...row.facility, ward: f.ward, district: f.district,
        facilityTypeId: f.facilityTypeId, address: f.address, ownerName: f.ownerName } }, report };
    }),
    getCriteria(signal),
  ]);
  return { ...context, criteria: allCriteria.filter(c => !c.facilityTypeId || c.facilityTypeId === context.schedule.facility.facilityTypeId) };
}

export async function saveReport(scheduleId: string, payload: SaveDraft) {
  const response = await apiClient.patch<unknown, ApiResponse<Inspection>>('/inspections/' + scheduleId + '/draft', payload);
  return response.data;
}

export async function submitReport(scheduleId: string) {
  const response = await apiClient.post<unknown, ApiResponse<Inspection>>('/inspections/' + scheduleId + '/submit');
  return response.data;
}

export async function reviewReport(id: string, decision: Decision, reviewNote: string) {
  const response = await apiClient.patch<unknown, ApiResponse<{ inspection: Inspection; risk: RiskChange | null }>>(
    '/inspections/' + id + '/approve', { decision, reviewNote: reviewNote.trim() || undefined },
  );
  return response.data;
}

export type ReportStatus = Inspection['status'] | 'UNSTARTED';
export const reportLabels: Record<ReportStatus, string> = {
  UNSTARTED: 'Chưa lập', DRAFT: 'Bản nháp', SUBMITTED: 'Chờ duyệt', APPROVED: 'Đã duyệt', REJECTED: 'Đã trả lại',
};
export const resultLabels = { PASSED: 'Đạt', CONDITIONAL: 'Đạt có điều kiện', FAILED: 'Không đạt' };
export type RegisterQuery = { search: string; status: ReportStatus | ''; fromDate: string; toDate: string };
export type Page<T> = ApiResponse<T[]> & { meta: { totalPages: number; total: number } };
export type RegisterRow = ScheduleRow & {
  facility: { ward: string; district: string }; updatedAt: string; lastEditedByName: string | null;
  inspection: (Pick<Inspection, 'id' | 'status' | 'score' | 'result' | 'updatedAt'> & { lastEditedByName: string | null }) | null;
};
export function listInspections(page: number, query: RegisterQuery, signal: AbortSignal) {
  const params = Object.fromEntries(Object.entries(query).filter(([, value]) => value !== ''));
  return apiClient.get<unknown, Page<RegisterRow>>('/inspections', { params: { ...params, page, limit: 20 }, signal }).catch(error => {
    if (!missingEndpoint(error)) throw error;
    return legacyList(page, query, signal, getReport);
  });
}
export function listAssignees(signal: AbortSignal) {
  return get<{ id: string; fullName: string }[]>('/inspections/assignees', signal).catch(error => {
    if (!missingEndpoint(error)) throw error;
    return legacyAssignees(signal);
  });
}
export function createSchedule(body: { inspectorId: string; facilityId: string; plannedDate: string; inspectionType: string }) {
  return apiClient.post<unknown, ApiResponse<ScheduleRow>>('/schedules', body).then(r => r.data);
}
export type AuditEntry = {
  id: string; createdAt: string; actorName: string; actorRole: string; note: string | null;
  action: 'CREATE' | 'SAVE_DRAFT' | 'SUBMIT' | 'APPROVE' | 'REJECT' | 'REVISE' | 'PRINT';
  changes: { field: string; before: unknown; after: unknown }[];
};
export function getAuditLogs(id: string, page: number, signal: AbortSignal) {
  return apiClient.get<unknown, Page<AuditEntry>>('/inspections/' + id + '/audit-logs', { params: { page, limit: 10 }, signal }).catch(error => {
    if (!missingEndpoint(error)) throw error;
    return legacyAudit(id, page, signal);
  });
}
export function recordPrint(id: string) { return apiClient.post('/inspections/' + id + '/print'); }
export function reviseInspection(id: string, reason: string) {
  return apiClient.post<unknown, ApiResponse<{ scheduleId: string }>>('/inspections/' + id + '/revisions', { reason }).then(r => r.data);
}
export const localDate = (date: string, time = false) => new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric',
  ...(time ? { hour: '2-digit', minute: '2-digit' } : {}),
}).format(new Date(date));
