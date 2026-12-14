/**
 * Hằng số và quy tắc dùng chung cho module Vi phạm (FR-07).
 */
export const VIOLATION_STATUSES = ['OPEN', 'FIXING', 'RESOLVED', 'OVERDUE'] as const;
export type ViolationStatus = (typeof VIOLATION_STATUSES)[number];

export const VIOLATION_SEVERITIES = ['MINOR', 'MAJOR', 'CRITICAL'] as const;
export type ViolationSeverity = (typeof VIOLATION_SEVERITIES)[number];

/** Chỉ cho phép ảnh JPG/PNG làm ảnh minh chứng khắc phục. */
export const EVIDENCE_MIME: readonly string[] = ['image/jpeg', 'image/png'];

export const EVIDENCE_FOLDER = 'evidences';
export const EVIDENCE_MAX_BYTES = 10 * 1024 * 1024;
export const EVIDENCE_ACCESS_LEVEL = 'OFFICER_AND_OWNER';
export const EVIDENCE_OFFICER_ONLY = 'OFFICER_ONLY';

/** Thời hạn Presigned URL (giây) trả kèm ảnh minh chứng. */
export const EVIDENCE_URL_TTL_SECONDS = 300;

export const VIOLATION_DECISIONS = ['APPROVED', 'REJECTED'] as const;
export type ViolationDecision = (typeof VIOLATION_DECISIONS)[number];

export const INCIDENT_TYPES = [
  'FIRE',
  'ELECTRICAL',
  'LEAK',
  'FALSE_ALARM',
  'OTHER',
] as const;
export type IncidentType = (typeof INCIDENT_TYPES)[number];
