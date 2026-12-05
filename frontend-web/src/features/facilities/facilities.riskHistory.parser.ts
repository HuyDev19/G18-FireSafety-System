import type { FacilityRiskHistory, FacilityRiskHistoryInspection } from './facilities.types';

function invalid(): never { throw new Error('Invalid risk history response'); }
function object(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return invalid();
  return value as Record<string, unknown>;
}
function text(value: unknown): string {
  return typeof value === 'string' ? value : invalid();
}
function identifier(value: unknown): string {
  const result = text(value);
  return result.trim() ? result : invalid();
}
function nullable<T>(value: unknown, parse: (item: unknown) => T): T | null {
  return value === null ? null : parse(value);
}
function score(value: unknown, integer = true): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100
    || (integer && !Number.isSafeInteger(value))) return invalid();
  return value;
}
function date(value: unknown): string {
  const result = text(value);
  // Require a complete ISO timestamp and reject normalized impossible calendar dates.
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/.exec(result);
  if (!match || !Number.isFinite(Date.parse(result))) return invalid();
  const [year, month, day, hour, minute, second] = match.slice(1, 7).map(Number);
  const calendar = new Date(0);
  calendar.setUTCFullYear(year, month - 1, day);
  if (calendar.getUTCFullYear() !== year || calendar.getUTCMonth() !== month - 1
    || calendar.getUTCDate() !== day || hour > 23 || minute > 59 || second > 59) return invalid();
  return result;
}
function inspection(value: unknown): FacilityRiskHistoryInspection {
  const item = object(value);
  return {
    id: identifier(item.id), score: score(item.score, false), result: text(item.result),
    submittedAt: nullable(item.submittedAt, date), approvedAt: nullable(item.approvedAt, date),
  };
}

/** Pure boundary parser; the adapter normalizes failures to FacilitiesApiError. */
export function parseFacilityRiskHistory(value: unknown, facilityId: string): FacilityRiskHistory[] {
  if (!Array.isArray(value)) return invalid();
  const ids = new Set<string>();
  return value.map((entry: unknown) => {
    const item = object(entry);
    const row: FacilityRiskHistory = {
      id: identifier(item.id), facilityId: identifier(item.facilityId),
      inspectionId: nullable(item.inspectionId, identifier),
      scoreBefore: score(item.scoreBefore), scoreAfter: score(item.scoreAfter),
      triggerEvent: identifier(item.triggerEvent), changeReason: nullable(item.changeReason, text),
      recordedAt: date(item.recordedAt), inspection: nullable(item.inspection, inspection),
    };
    if (row.facilityId.toLowerCase() !== facilityId.toLowerCase() || ids.has(row.id)
      || (row.inspection !== null && row.inspection.id !== row.inspectionId)) return invalid();
    ids.add(row.id);
    return row;
  });
}
