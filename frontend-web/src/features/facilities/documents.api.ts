import axios from 'axios';
import { apiClient } from '../../services/apiClient';
import { useAuthStore } from '../../stores/useAuthStore';
import { hasAuthenticatedSession } from '../auth/authRouting';
import { parseDocument, parseDocumentDelete, parseDocumentDownload, parseFacilityDocuments } from './documents.parser';
import { validateDocumentId, validateDocumentsQuery, validateDocumentUpload } from './documents.validation';
import { DocumentsApiError } from './documents.types';
import type { DocumentsErrorCode, DocumentsQuery, DocumentUploadInput } from './documents.types';

export function normalizeDocumentsError(error: unknown): DocumentsApiError {
  if (error instanceof DocumentsApiError) return error;
  if (axios.isCancel(error) || (error instanceof Error && error.name === 'AbortError')) return new DocumentsApiError('CANCELED');
  if (axios.isAxiosError(error)) {
    if (error.code === 'ERR_CANCELED') return new DocumentsApiError('CANCELED');
    if (error.response) {
      const status = error.response.status;
      const codes: Partial<Record<number, DocumentsErrorCode>> = {
        400: 'BAD_REQUEST', 401: 'UNAUTHORIZED', 403: 'FORBIDDEN', 404: 'NOT_FOUND', 409: 'CONFLICT',
        413: 'FILE_TOO_LARGE', 415: 'UNSUPPORTED_MEDIA', 422: 'BAD_REQUEST', 429: 'RATE_LIMITED',
      };
      return new DocumentsApiError(codes[status] ?? (status >= 500 ? 'SERVER_ERROR' : 'UNKNOWN'), { status });
    }
    if (error.code === 'ETIMEDOUT' || error.code === 'ECONNABORTED') return new DocumentsApiError('TIMEOUT');
    if (error.code === 'ERR_NETWORK' || error.request) return new DocumentsApiError('NETWORK_ERROR');
  }
  return new DocumentsApiError('UNKNOWN');
}
export function isDocumentsRequestCanceled(error: unknown): boolean {
  return error instanceof DocumentsApiError && error.code === 'CANCELED';
}
/** UI affordance only; Backend authorizes the facility and current record on every mutation. */
export function canMutateDocuments(role: unknown): boolean { return role === 'ADMIN' || role === 'INSPECTOR'; }
function checkSignal(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DocumentsApiError('CANCELED');
}
/** Same strict credential/reference/scope isolation as the existing feature adapters. */
async function request<T>(mutation: boolean, execute: (signal: AbortSignal, markSent: () => void) => Promise<T>,
  signal?: AbortSignal): Promise<T> {
  const { user, token, refreshToken, isMfaAuthenticated } = useAuthStore.getState();
  const scope = JSON.stringify(user), controller = new AbortController();
  const isCurrent = () => {
    const current = useAuthStore.getState();
    return hasAuthenticatedSession(current) && current.user === user && current.token === token
      && current.refreshToken === refreshToken && current.isMfaAuthenticated === isMfaAuthenticated
      && JSON.stringify(current.user) === scope;
  };
  const abort = () => controller.abort();
  const unsubscribe = useAuthStore.subscribe(() => { if (!isCurrent()) abort(); });
  signal?.addEventListener('abort', abort, { once: true });
  let sent = false;
  try {
    checkSignal(signal);
    if (!isCurrent()) throw new DocumentsApiError('UNAUTHORIZED');
    if (mutation && !canMutateDocuments(user?.role)) throw new DocumentsApiError('FORBIDDEN');
    checkSignal(controller.signal);
    const result = await execute(controller.signal, () => { sent = true; });
    checkSignal(controller.signal);
    if (!isCurrent()) throw new DocumentsApiError('CANCELED');
    return result;
  } catch (error) {
    const normalized = controller.signal.aborted ? new DocumentsApiError('CANCELED') : normalizeDocumentsError(error);
    if (!mutation) throw normalized;
    const rejected = normalized.status !== undefined && [400, 401, 403, 404, 409, 413, 415, 422, 429].includes(normalized.status);
    throw new DocumentsApiError(normalized.code, { status: normalized.status, field: normalized.field,
      message: normalized.message, mutationOutcome: !sent ? 'not-sent' : rejected ? 'rejected' : 'unknown' });
  } finally {
    unsubscribe();
    signal?.removeEventListener('abort', abort);
  }
}
export async function getFacilityDocuments(facilityId: string, query: DocumentsQuery = {}, signal?: AbortSignal) {
  return request(false, async (requestSignal) => {
    validateDocumentId(facilityId);
    const params = validateDocumentsQuery(query);
    const response: unknown = await apiClient.get<unknown, unknown>(
      `/facilities/${encodeURIComponent(facilityId)}/documents`, { params, signal: requestSignal });
    return parseFacilityDocuments(response, facilityId, params);
  }, signal);
}
export async function getDocument(facilityId: string, documentId: string, signal?: AbortSignal) {
  return request(false, async (requestSignal) => {
    validateDocumentId(facilityId); validateDocumentId(documentId);
    const response: unknown = await apiClient.get<unknown, unknown>(`/documents/${encodeURIComponent(documentId)}`, { signal: requestSignal });
    return parseDocument(response, facilityId, documentId);
  }, signal);
}
/** Request a fresh URL every time. Never cache it or fetch the storage URL using apiClient. */
export async function getDocumentDownload(facilityId: string, documentId: string, signal?: AbortSignal) {
  return request(false, async (requestSignal) => {
    validateDocumentId(facilityId); validateDocumentId(documentId);
    const response: unknown = await apiClient.get<unknown, unknown>(`/documents/${encodeURIComponent(documentId)}/download`, { signal: requestSignal });
    return parseDocumentDownload(response, facilityId, documentId);
  }, signal);
}
/** Exactly one POST. Uncertain outcomes must be reconciled by reading, never automatic retries. */
export async function uploadDocument(input: DocumentUploadInput, signal?: AbortSignal) {
  return request(true, async (requestSignal, markSent) => {
    validateDocumentUpload(input);
    const body = new FormData();
    body.append('file', input.file, input.file.name);
    for (const field of ['facilityId', 'docType', 'title', 'issuedDate', 'docNumber', 'expiresAt', 'issuingAuthority'] as const) {
      if (input[field] !== undefined) body.append(field, input[field]);
    }
    checkSignal(requestSignal);
    markSent();
    const response: unknown = await apiClient.post<unknown, unknown>('/documents/upload', body,
      { signal: requestSignal, headers: { 'Content-Type': undefined } });
    return parseDocument(response, input.facilityId);
  }, signal);
}
/** Exactly one DELETE; no optimistic deletion or automatic retry. */
export async function deleteDocument(facilityId: string, documentId: string, signal?: AbortSignal) {
  return request(true, async (requestSignal, markSent) => {
    validateDocumentId(facilityId); validateDocumentId(documentId);
    checkSignal(requestSignal);
    markSent();
    const response: unknown = await apiClient.delete<unknown, unknown>(`/documents/${encodeURIComponent(documentId)}`, { signal: requestSignal });
    return parseDocumentDelete(response, facilityId, documentId);
  }, signal);
}
