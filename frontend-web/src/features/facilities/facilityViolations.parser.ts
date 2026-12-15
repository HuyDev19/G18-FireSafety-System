import { ViolationApiError, violationSeverities, violationStatuses } from './facilityViolations.types';
import type {
  EvidenceAccessLevel, FacilityViolation, FacilityViolationDetail, FacilityViolationsPage,
  ViolationEvidence, ViolationQuery, ViolationUploadResult, ViolationUrlPolicy,
} from './facilityViolations.types';
import { defaultViolationUrlPolicy, isViolationUuid, validateViolationQuery } from './facilityViolations.validation';

function invalid(): never { throw new ViolationApiError('MALFORMED_RESPONSE'); }
function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : invalid();
}
function text(value: unknown): string { return typeof value === 'string' ? value : invalid(); }
function uuid(value: unknown): string { return isViolationUuid(value) ? value : invalid(); }
function equalId(a: string, b: string): boolean { return a.toLowerCase() === b.toLowerCase(); }
function nullable<T>(value: unknown, parse: (item: unknown) => T): T | null { return value === null ? null : parse(value); }
function integer(value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max ? value : invalid();
}
function choice<T extends string>(value: unknown, values: readonly T[]): T {
  return values.find((item) => item === value) ?? invalid();
}
function timestamp(value: unknown): string {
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
function envelope(value: unknown): Record<string, unknown> {
  const result = record(value);
  if (result.success !== true || typeof result.message !== 'string'
    || !Object.prototype.hasOwnProperty.call(result, 'data')) return invalid();
  return result;
}
function violation(value: unknown, facilityId: string): FacilityViolation {
  const item = record(value), facility = record(item.facility);
  const result: FacilityViolation = {
    id: uuid(item.id), facilityId: uuid(item.facilityId), inspectionId: nullable(item.inspectionId, uuid),
    description: text(item.description), severity: choice(item.severity, violationSeverities),
    legalBasis: nullable(item.legalBasis, text), actionTaken: nullable(item.actionTaken, text),
    deadline: timestamp(item.deadline), status: choice(item.status, violationStatuses),
    resolvedAt: nullable(item.resolvedAt, timestamp), resolutionNote: nullable(item.resolutionNote, text),
    createdAt: timestamp(item.createdAt), updatedAt: timestamp(item.updatedAt),
    facility: { id: uuid(facility.id), code: text(facility.code), name: text(facility.name), district: text(facility.district) },
  };
  if (!equalId(result.facilityId, facilityId) || !equalId(result.facility.id, facilityId)) return invalid();
  // Legacy evidenceImageUrls and storage keys are intentionally not exposed by this data layer.
  return result;
}
function signedUrl(value: unknown, policy: ViolationUrlPolicy): string {
  const result = text(value);
  if (!result || /[\s\u0000-\u001f\u007f]/.test(result)) return invalid();
  let url: URL;
  try { url = new URL(result); } catch { return invalid(); }
  if ((url.protocol !== 'https:' && !(policy.allowHttp && url.protocol === 'http:'))
    || url.username || url.password || url.hash
    || (policy.allowedOrigins && !policy.allowedOrigins.includes(url.origin))) return invalid();
  return result;
}
export function parseViolationEvidence(value: unknown, violationId: string,
  policy: ViolationUrlPolicy = defaultViolationUrlPolicy()): ViolationEvidence {
  const item = record(value), uploader = record(item.uploadedBy);
  const result: ViolationEvidence = {
    id: uuid(item.id), violationId: uuid(item.violationId), fileName: text(item.fileName),
    // Prisma metadata defaults to zero; this is distinct from rejecting an empty upload file.
    fileSize: integer(item.fileSize), mimeType: choice(item.mimeType, ['image/jpeg', 'image/png']),
    uploadedBy: { id: uuid(uploader.id), fullName: text(uploader.fullName) },
    uploadedByRole: choice(item.uploadedByRole, ['ADMIN', 'LEADER', 'INSPECTOR', 'OWNER']),
    uploadedAt: timestamp(item.uploadedAt),
    accessLevel: choice<EvidenceAccessLevel>(item.accessLevel, ['OFFICER_ONLY', 'OFFICER_AND_OWNER', 'PUBLIC_AUDIT']),
    note: nullable(item.note, text), presignedUrl: signedUrl(item.presignedUrl, policy),
    expiresInSeconds: integer(item.expiresInSeconds, 1),
  };
  if (!equalId(result.violationId, violationId) || !result.fileName.trim()) return invalid();
  return result;
}
function unique<T extends { id: string }>(rows: T[]): T[] {
  if (new Set(rows.map((row) => row.id.toLowerCase())).size !== rows.length) return invalid();
  return rows;
}
export function parseFacilityViolations(value: unknown, query: ViolationQuery): FacilityViolationsPage {
  const expected = validateViolationQuery(query), result = envelope(value), rawMeta = record(result.meta);
  const meta = { page: integer(rawMeta.page, 1), limit: integer(rawMeta.limit, 1, 100),
    total: integer(rawMeta.total), totalPages: integer(rawMeta.totalPages) };
  if (meta.page !== expected.page || meta.limit !== expected.limit
    || meta.totalPages !== Math.ceil(meta.total / meta.limit) || !Array.isArray(result.data)) return invalid();
  const data = unique(result.data.map((item: unknown) => violation(item, expected.facilityId)));
  if (data.length > meta.limit || data.length > meta.total || (meta.page > meta.totalPages && data.length)
    || data.some((item) => (expected.status && item.status !== expected.status)
      || (expected.severity && item.severity !== expected.severity))) return invalid();
  return { data, meta };
}
export function parseFacilityViolationDetail(value: unknown, facilityId: string, violationId: string,
  policy: ViolationUrlPolicy = defaultViolationUrlPolicy()): FacilityViolationDetail {
  const item = record(envelope(value).data), base = violation(item, facilityId);
  if (!equalId(base.id, violationId) || !Array.isArray(item.evidences)) return invalid();
  const evidences = unique(item.evidences.map((entry: unknown) => parseViolationEvidence(entry, violationId, policy)));
  return { ...base, evidences };
}
export function parseViolationUploadResult(value: unknown, violationId: string,
  policy: ViolationUrlPolicy = defaultViolationUrlPolicy()): ViolationUploadResult {
  const data = record(envelope(value).data);
  return { evidence: parseViolationEvidence(data.evidence, violationId, policy),
    violationStatus: choice(data.violationStatus, violationStatuses) };
}
