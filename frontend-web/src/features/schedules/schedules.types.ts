import type { RiskLevelCode } from '../../types/pccc.types';

export const SCHEDULE_STATUSES = ['PLANNED', 'IN_PROGRESS', 'COMPLETED', 'OVERDUE', 'CANCELLED'] as const;
export const INSPECTION_TYPES = ['PERIODIC', 'SURPRISE', 'REINSPECTION'] as const;
export type ScheduleStatus = typeof SCHEDULE_STATUSES[number];
export type InspectionType = typeof INSPECTION_TYPES[number];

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
  fromDate?: string;
  toDate?: string;
  facilityId?: string;
  inspectorId?: string;
}

export interface SchedulesPage {
  data: Schedule[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

// Contract preparation only. No mutation request is implemented in S04.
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
