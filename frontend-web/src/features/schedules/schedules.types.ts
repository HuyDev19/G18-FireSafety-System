import type { RiskLevelCode } from '../../types/pccc.types';

export const SCHEDULE_STATUSES = ['PLANNED', 'IN_PROGRESS', 'COMPLETED', 'OVERDUE', 'CANCELLED'] as const;
export const INSPECTION_TYPES = ['PERIODIC', 'SURPRISE', 'REINSPECTION'] as const;
export type ScheduleStatus = typeof SCHEDULE_STATUSES[number];
export type InspectionType = typeof INSPECTION_TYPES[number];

// Leader confirmed 2026-12-07. Enable only after Role 4 merges BOTH query DTO and service filtering.
export const SCHEDULE_INSPECTION_TYPE_FILTER_AVAILABLE: boolean = false;

export interface Schedule {
  id: string;
  facilityId: string;
  inspectorId: string;
  plannedDate: string;
  inspectionType: InspectionType;
  status: ScheduleStatus;
  rescheduleNote: string | null;
  createdAt: string;
  updatedAt: string;
  facility: { id: string; code: string; name: string; district: string; riskLevel: RiskLevelCode };
  inspector: { id: string; fullName: string };
}

export interface SchedulesQuery {
  page?: number;
  limit?: number;
  status?: ScheduleStatus;
  inspectionType?: InspectionType;
  fromDate?: string;
  toDate?: string;
  facilityId?: string;
  inspectorId?: string;
}

export interface SchedulesPage {
  data: Schedule[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

// Contract preparation only; no mutations in S05.1. Leader confirmed 2026-12-07:
// S06: eligible inspector = INSPECTOR + isActive, no mandatory facility areaCode match.
// PERIODIC working days/holidays/weekends are validated by Backend, not this UI.
// S07: COMPLETED/CANCELLED are terminal; OVERDUE -> PLANNED needs a new valid
// plannedDate and rescheduleNote. Never set COMPLETED directly. Navigation rights
// do not imply PATCH rights; Inspection read-only integration remains out of scope.
export interface CreateSchedulePayload {
  facilityId: string;
  inspectorId: string;
  plannedDate: string;
  inspectionType?: InspectionType;
}
export interface UpdateScheduleStatusPayload {
  status: ScheduleStatus;
  plannedDate?: string;
  rescheduleNote?: string;
}
export interface CreatedSchedule extends Schedule {
  recurrenceMonths: number;
  suggestedNextDate: string;
}
