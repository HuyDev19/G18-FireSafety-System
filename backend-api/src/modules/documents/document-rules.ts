import {
  ALLOWED_MIME_TYPES,
  MAX_UPLOAD_BYTES,
  STORAGE_URL_TTL_SECONDS,
} from '../../common/storage/storage.constants';

export const DOCUMENT_TYPES = [
  'DESIGN_APPROVAL',
  'ACCEPTANCE',
  'FIRE_PLAN',
  'BUSINESS_LICENSE',
  'INSPECTION_RECORD',
  'INSURANCE',
  'OTHER',
] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export const DOCUMENT_EXPIRY_STATUSES = [
  'NO_EXPIRY',
  'VALID',
  'EXPIRING_SOON',
  'EXPIRED',
] as const;
export type DocumentExpiryStatus = (typeof DOCUMENT_EXPIRY_STATUSES)[number];

export const DOCUMENT_FOLDER = 'documents';
export const DOCUMENT_MAX_BYTES = MAX_UPLOAD_BYTES;
export const DOCUMENT_ALLOWED_MIME = ALLOWED_MIME_TYPES;
export const DOCUMENT_URL_TTL_SECONDS = STORAGE_URL_TTL_SECONDS;
export const DOCUMENT_EXPIRING_SOON_DAYS = 30;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface DocumentExpiryInfo {
  expiryStatus: DocumentExpiryStatus;
  daysUntilExpiry: number | null;
  isExpired: boolean;
  isExpiringSoon: boolean;
}

export function computeDocumentExpiry(
  expiresAt: Date | null | undefined,
  now: Date = new Date(),
): DocumentExpiryInfo {
  if (!expiresAt) {
    return {
      expiryStatus: 'NO_EXPIRY',
      daysUntilExpiry: null,
      isExpired: false,
      isExpiringSoon: false,
    };
  }

  const diffMs = expiresAt.getTime() - now.getTime();
  const daysUntilExpiry = Math.ceil(diffMs / MS_PER_DAY);

  if (diffMs < 0) {
    return {
      expiryStatus: 'EXPIRED',
      daysUntilExpiry,
      isExpired: true,
      isExpiringSoon: false,
    };
  }

  if (daysUntilExpiry <= DOCUMENT_EXPIRING_SOON_DAYS) {
    return {
      expiryStatus: 'EXPIRING_SOON',
      daysUntilExpiry,
      isExpired: false,
      isExpiringSoon: true,
    };
  }

  return {
    expiryStatus: 'VALID',
    daysUntilExpiry,
    isExpired: false,
    isExpiringSoon: false,
  };
}
