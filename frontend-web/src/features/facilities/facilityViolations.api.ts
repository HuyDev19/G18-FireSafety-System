import axios from 'axios';
import { apiClient } from '../../services/apiClient';
import { useAuthStore } from '../../stores/useAuthStore';
import { parseFacilityViolationDetail, parseFacilityViolations, parseViolationUploadResult } from './facilityViolations.parser';
import { captureViolationSession, isViolationSessionCurrent } from './facilityViolations.permissions';
import { validateViolationId, validateViolationQuery, validateViolationUpload } from './facilityViolations.validation';
import { ViolationApiError } from './facilityViolations.types';
import type { ViolationErrorCode, ViolationQuery, ViolationUploadInput } from './facilityViolations.types';

export function normalizeViolationError(error: unknown): ViolationApiError {
  if (error instanceof ViolationApiError) return error;
  if (axios.isCancel(error) || (error instanceof Error && error.name === 'AbortError')) return new ViolationApiError('CANCELED');
  if (axios.isAxiosError(error)) {
    if (error.code === 'ERR_CANCELED') return new ViolationApiError('CANCELED');
    if (error.response) {
      const status = error.response.status;
      const codes: Partial<Record<number, ViolationErrorCode>> = {
        400: 'BAD_REQUEST', 401: 'UNAUTHORIZED', 403: 'FORBIDDEN', 404: 'NOT_FOUND',
        413: 'FILE_TOO_LARGE', 429: 'RATE_LIMITED',
      };
      return new ViolationApiError(codes[status] ?? (status >= 500 ? 'SERVER_ERROR' : 'UNKNOWN'), { status });
    }
    if (error.code === 'ETIMEDOUT' || error.code === 'ECONNABORTED') return new ViolationApiError('TIMEOUT');
    if (error.code === 'ERR_NETWORK' || error.request) return new ViolationApiError('NETWORK_ERROR');
  }
  return new ViolationApiError('UNKNOWN');
}
export function isViolationRequestCanceled(error: unknown): boolean {
  return error instanceof ViolationApiError && error.code === 'CANCELED';
}
function checkSignal(signal?: AbortSignal) {
  if (signal?.aborted) throw new ViolationApiError('CANCELED');
}
export async function getFacilityViolations(query: ViolationQuery, signal?: AbortSignal) {
  try {
    const params = validateViolationQuery(query);
    checkSignal(signal);
    const response: unknown = await apiClient.get<unknown, unknown>('/violations', { params, signal });
    checkSignal(signal);
    return parseFacilityViolations(response, params);
  } catch (error) { throw signal?.aborted ? new ViolationApiError('CANCELED') : normalizeViolationError(error); }
}
export async function getFacilityViolationDetail(facilityId: string, violationId: string, signal?: AbortSignal) {
  try {
    validateViolationId(facilityId); validateViolationId(violationId); checkSignal(signal);
    const response: unknown = await apiClient.get<unknown, unknown>(`/violations/${encodeURIComponent(violationId)}`, { signal });
    checkSignal(signal);
    return parseFacilityViolationDetail(response, facilityId, violationId);
  } catch (error) { throw signal?.aborted ? new ViolationApiError('CANCELED') : normalizeViolationError(error); }
}
/** One POST only. An uncertain outcome requires a detail refresh, never an automatic retry. */
export async function uploadViolationEvidence(facilityId: string, violationId: string,
  input: ViolationUploadInput, signal?: AbortSignal) {
  const session = captureViolationSession();
  const controller = new AbortController();
  const abort = () => controller.abort();
  let sent = false;
  const unsubscribe = useAuthStore.subscribe(() => { if (!isViolationSessionCurrent(session)) abort(); });
  signal?.addEventListener('abort', abort, { once: true });
  try {
    validateViolationId(facilityId); validateViolationId(violationId); validateViolationUpload(input);
    checkSignal(signal);
    if (!isViolationSessionCurrent(session)) throw new ViolationApiError('UNAUTHORIZED');
    if (!['ADMIN', 'INSPECTOR', 'OWNER'].includes(session.user?.role ?? '')) throw new ViolationApiError('FORBIDDEN');
    checkSignal(controller.signal);
    const body = new FormData();
    body.append('file', input.file, input.file.name);
    if (input.note !== undefined) body.append('note', input.note);
    sent = true;
    const response: unknown = await apiClient.post<unknown, unknown>(
      `/violations/${encodeURIComponent(violationId)}/evidences`, body,
      // Clear the shared JSON header. The browser supplies multipart/form-data with its boundary.
      { signal: controller.signal, headers: { 'Content-Type': undefined } },
    );
    checkSignal(controller.signal);
    if (!isViolationSessionCurrent(session)) throw new ViolationApiError('CANCELED');
    return parseViolationUploadResult(response, violationId);
  } catch (error) {
    const normalized = controller.signal.aborted ? new ViolationApiError('CANCELED') : normalizeViolationError(error);
    const rejected = normalized.status !== undefined && [400, 401, 403, 404, 413, 429].includes(normalized.status);
    throw new ViolationApiError(normalized.code, {
      status: normalized.status, field: normalized.field,
      message: normalized.message,
      mutationOutcome: !sent ? 'not-sent' : rejected ? 'rejected' : 'unknown',
    });
  } finally { unsubscribe(); signal?.removeEventListener('abort', abort); }
}
