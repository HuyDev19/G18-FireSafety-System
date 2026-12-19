import { ViolationApiError, violationSeverities, violationStatuses } from './facilityViolations.types';
import type { ViolationQuery, ViolationUploadInput, ViolationUrlPolicy } from './facilityViolations.types';

export const VIOLATION_EVIDENCE_MAX_BYTES = 10 * 1024 * 1024;
export const VIOLATION_NOTE_MAX_LENGTH = 1000;
export const isViolationUuid = (value: unknown): value is string => typeof value === 'string'
  && /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(value);

export function validateViolationId(value: unknown): string {
  if (!isViolationUuid(value)) throw new ViolationApiError('BAD_REQUEST');
  return value;
}
export function validateViolationQuery(query: ViolationQuery): Required<Pick<ViolationQuery, 'facilityId' | 'page' | 'limit'>> & ViolationQuery {
  if (!query || typeof query !== 'object' || Array.isArray(query)) throw new ViolationApiError('BAD_REQUEST');
  const facilityId = validateViolationId(query.facilityId);
  // QueryViolationsDto explicitly requires UUID v4; path parameters use ParseUUIDPipe('all').
  if (!/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(facilityId)) {
    throw new ViolationApiError('BAD_REQUEST');
  }
  const page = query.page === undefined ? 1 : query.page;
  const limit = query.limit === undefined ? 20 : query.limit;
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100
    || (query.status !== undefined && !violationStatuses.includes(query.status))
    || (query.severity !== undefined && !violationSeverities.includes(query.severity))) {
    throw new ViolationApiError('BAD_REQUEST');
  }
  return { facilityId, page, limit, ...(query.status === undefined ? {} : { status: query.status }),
    ...(query.severity === undefined ? {} : { severity: query.severity }) };
}
export function validateViolationUpload(input: ViolationUploadInput): void {
  const fail = (field: 'file' | 'note', message: string, code: 'BAD_REQUEST' | 'FILE_TOO_LARGE' = 'BAD_REQUEST'): never => {
    throw new ViolationApiError(code, { field, message, mutationOutcome: 'not-sent' });
  };
  if (!input || typeof File === 'undefined' || !(input.file instanceof File)) fail('file', 'Vui lòng chọn ảnh minh chứng.');
  const { file, note } = input;
  if (!file.size) fail('file', 'Ảnh minh chứng không được để trống.');
  if (file.size > VIOLATION_EVIDENCE_MAX_BYTES) fail('file', 'Ảnh minh chứng không được vượt quá 10 MB.', 'FILE_TOO_LARGE');
  const extension = /\.([^.]+)$/.exec(file.name)?.[1].toLowerCase();
  if (!((file.type === 'image/jpeg' && (extension === 'jpg' || extension === 'jpeg'))
    || (file.type === 'image/png' && extension === 'png'))) fail('file', 'Chỉ chấp nhận ảnh JPG, JPEG hoặc PNG.');
  // Match class-validator's Unicode character count; do not trim or rewrite the user's note.
  if (note !== undefined && (typeof note !== 'string' || Array.from(note).length > VIOLATION_NOTE_MAX_LENGTH)) {
    fail('note', 'Ghi chú tối đa 1.000 ký tự.');
  }
}
export function defaultViolationUrlPolicy(): ViolationUrlPolicy {
  const configuredApi = import.meta.env.VITE_API_BASE_URL;
  // HTTP is allowed in development; an HTTP deployment must explicitly configure an HTTP API.
  const httpDeployment = typeof window !== 'undefined' && window.location.protocol === 'http:'
    && typeof configuredApi === 'string' && /^http:\/\//i.test(configuredApi);
  return { allowHttp: import.meta.env.DEV || httpDeployment };
}
