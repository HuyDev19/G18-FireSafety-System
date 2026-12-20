import {
  DOCUMENT_URL_TTL_SECONDS, DocumentsApiError, documentTypes, documentExpiryStatuses, documentMimeTypes,
  type FacilityDocument, type FacilityDocumentsPage, type DocumentsQuery, type DocumentDownload,
  type DocumentDeleteResult, type DocumentUrlPolicy,
} from './documents.types';
import { defaultDocumentUrlPolicy, documentDateTimestamp, isDocumentUuid, validateDocumentsQuery } from './documents.validation';

function invalid(): never { throw new DocumentsApiError('MALFORMED_RESPONSE'); }
function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : invalid();
}
function text(value: unknown): string { return typeof value === 'string' ? value : invalid(); }
function uuid(value: unknown): string { return isDocumentUuid(value) ? value : invalid(); }
function integer(value: unknown, min = 0): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min ? value : invalid();
}
function bool(value: unknown): boolean { return typeof value === 'boolean' ? value : invalid(); }
function nullable<T>(value: unknown, parse: (item: unknown) => T): T | null { return value === null ? null : parse(value); }
function choice<T extends string>(value: unknown, choices: readonly T[]): T {
  return choices.find((item) => item === value) ?? invalid();
}
function timestamp(value: unknown): string {
  const result = text(value);
  return /^\d{4}-\d{2}-\d{2}T.+(?:Z|[+-]\d{2}:\d{2})$/.test(result)
    && documentDateTimestamp(result) !== null ? result : invalid();
}
function envelope(value: unknown): Record<string, unknown> {
  const item = record(value);
  if (item.success !== true || typeof item.message !== 'string' || !Object.prototype.hasOwnProperty.call(item, 'data')) return invalid();
  return item;
}
function sameId(a: string, b: string): boolean { return a.toLowerCase() === b.toLowerCase(); }
function identity(item: Record<string, unknown>, facilityId: string, documentId?: string) {
  const result = { id: uuid(item.id), facilityId: uuid(item.facilityId) };
  if (!sameId(result.facilityId, facilityId) || (documentId !== undefined && !sameId(result.id, documentId))) return invalid();
  return result;
}
function ttl(value: unknown): typeof DOCUMENT_URL_TTL_SECONDS {
  return value === DOCUMENT_URL_TTL_SECONDS ? DOCUMENT_URL_TTL_SECONDS : invalid();
}
function signedUrl(value: unknown, policy: DocumentUrlPolicy): string {
  const result = text(value);
  if (!result || /[\s\u0000-\u001f\u007f]/.test(result)) return invalid();
  let url: URL;
  try { url = new URL(result); } catch { return invalid(); }
  if ((url.protocol !== 'https:' && !(policy.allowHttp && url.protocol === 'http:'))
    || url.username || url.password || url.hash) return invalid();
  if (policy.allowedOrigins && !policy.allowedOrigins.includes(url.origin)) {
    throw new DocumentsApiError('UNTRUSTED_STORAGE_ORIGIN');
  }
  return result;
}
function optionalSignedUrl(value: unknown, policy: DocumentUrlPolicy): string | null {
  try { return signedUrl(value, policy); }
  catch (error) {
    if (error instanceof DocumentsApiError) return null;
    throw error;
  }
}
function optionalTtl(value: unknown): typeof DOCUMENT_URL_TTL_SECONDS | null {
  try { return ttl(value); }
  catch (error) {
    if (error instanceof DocumentsApiError) return null;
    throw error;
  }
}
function document(value: unknown, facilityId: string, documentId: string | undefined,
  policy: DocumentUrlPolicy, includeStorageGrant: boolean): FacilityDocument {
  const item = record(value);
  const result: FacilityDocument = {
    ...identity(item, facilityId, documentId), docType: choice(item.docType, documentTypes),
    title: text(item.title), docNumber: nullable(item.docNumber, text), issuedDate: timestamp(item.issuedDate),
    expiresAt: nullable(item.expiresAt, timestamp), issuingAuthority: nullable(item.issuingAuthority, text),
    mimeType: choice(item.mimeType, documentMimeTypes), fileSize: integer(item.fileSize), version: integer(item.version, 1),
    uploadedBy: nullable(item.uploadedBy, uuid), createdAt: timestamp(item.createdAt),
    // Preserve server expiry metadata verbatim. Never derive it from the browser clock.
    expiryStatus: choice(item.expiryStatus, documentExpiryStatuses),
    daysUntilExpiry: nullable(item.daysUntilExpiry, (n) => integer(n, Number.MIN_SAFE_INTEGER)),
    isExpired: bool(item.isExpired), isExpiringSoon: bool(item.isExpiringSoon),
    presignedUrl: includeStorageGrant ? optionalSignedUrl(item.presignedUrl, policy) : null,
    expiresInSeconds: includeStorageGrant ? optionalTtl(item.expiresInSeconds) : null,
  };
  if (item.facility !== undefined) {
    const facility = record(item.facility);
    result.facility = { id: uuid(facility.id), code: text(facility.code), name: text(facility.name), district: text(facility.district) };
    if (!sameId(result.facility.id, facilityId)) return invalid();
  }
  // Whitelist fields: internal storage keys and private facility fields never escape this parser.
  return result;
}
export function parseFacilityDocuments(value: unknown, facilityId: string, query: DocumentsQuery = {},
  policy: DocumentUrlPolicy = defaultDocumentUrlPolicy()): FacilityDocumentsPage {
  const item = envelope(value), pagination = record(item.meta), requested = validateDocumentsQuery(query);
  const meta = { page: integer(pagination.page, 1), limit: integer(pagination.limit, 1),
    total: integer(pagination.total), totalPages: integer(pagination.totalPages) };
  if (meta.page !== requested.page || meta.limit !== requested.limit || meta.limit > 100
    || meta.totalPages !== Math.ceil(meta.total / meta.limit) || !Array.isArray(item.data)) return invalid();
  const data = item.data.map((row) => document(row, facilityId, undefined, policy, false));
  const expectedRows = Math.max(0, Math.min(meta.limit, meta.total - (meta.page - 1) * meta.limit));
  if (data.length !== expectedRows || new Set(data.map((row) => row.id.toLowerCase())).size !== data.length) return invalid();
  return { data, meta };
}
export function parseDocument(value: unknown, facilityId: string, documentId?: string,
  policy: DocumentUrlPolicy = defaultDocumentUrlPolicy()): FacilityDocument {
  return document(envelope(value).data, facilityId, documentId, policy, true);
}
export function parseDocumentDownload(value: unknown, facilityId: string, documentId: string,
  policy: DocumentUrlPolicy = defaultDocumentUrlPolicy()): DocumentDownload {
  const item = record(envelope(value).data);
  const result: DocumentDownload = {
    ...identity(item, facilityId, documentId), docType: choice(item.docType, documentTypes), title: text(item.title),
    docNumber: nullable(item.docNumber, text), mimeType: choice(item.mimeType, documentMimeTypes),
    fileSize: integer(item.fileSize), version: integer(item.version, 1), downloadUrl: signedUrl(item.downloadUrl, policy),
    presignedUrl: signedUrl(item.presignedUrl, policy), expiresInSeconds: ttl(item.expiresInSeconds),
  };
  if (result.downloadUrl !== result.presignedUrl) return invalid();
  return result;
}
export function parseDocumentDelete(value: unknown, facilityId: string, documentId: string): DocumentDeleteResult {
  const item = record(envelope(value).data);
  return { ...identity(item, facilityId, documentId), message: text(item.message) };
}
