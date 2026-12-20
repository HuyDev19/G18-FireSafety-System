export const documentTypes = [
  'DESIGN_APPROVAL', 'ACCEPTANCE', 'FIRE_PLAN', 'BUSINESS_LICENSE',
  'INSPECTION_RECORD', 'INSURANCE', 'OTHER',
] as const;
export const documentExpiryStatuses = ['NO_EXPIRY', 'VALID', 'EXPIRING_SOON', 'EXPIRED'] as const;
export const documentMimeTypes = ['application/pdf', 'image/jpeg', 'image/png'] as const;
export const DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;
export const DOCUMENT_URL_TTL_SECONDS = 300;
export type DocumentType = (typeof documentTypes)[number];
export type DocumentExpiryStatus = (typeof documentExpiryStatuses)[number];
export type DocumentMimeType = (typeof documentMimeTypes)[number];
export interface DocumentFacility { id: string; code: string; name: string; district: string }
export interface FacilityDocument {
  id: string;
  facilityId: string;
  docType: DocumentType;
  title: string;
  docNumber: string | null;
  issuedDate: string;
  expiresAt: string | null;
  issuingAuthority: string | null;
  mimeType: DocumentMimeType;
  fileSize: number;
  version: number;
  uploadedBy: string | null;
  createdAt: string;
  expiryStatus: DocumentExpiryStatus;
  daysUntilExpiry: number | null;
  isExpired: boolean;
  isExpiringSoon: boolean;
  /** Short-lived URL only. Never persist it or request it through apiClient. */
  presignedUrl: string | null;
  expiresInSeconds: typeof DOCUMENT_URL_TTL_SECONDS | null;
  facility?: DocumentFacility;
}
export interface DocumentsQuery {
  page?: number;
  limit?: number;
  search?: string;
  docType?: DocumentType;
  expiryStatus?: DocumentExpiryStatus;
  expiringWithinDays?: number;
  includeExpired?: boolean;
}
export interface DocumentsPagination { page: number; limit: number; total: number; totalPages: number }
export interface FacilityDocumentsPage { data: FacilityDocument[]; meta: DocumentsPagination }
export interface DocumentUploadInput {
  facilityId: string;
  file: File;
  docType: DocumentType;
  title: string;
  docNumber?: string;
  issuedDate: string;
  expiresAt?: string;
  issuingAuthority?: string;
}
export interface DocumentDownload {
  id: string;
  facilityId: string;
  docType: DocumentType;
  title: string;
  docNumber: string | null;
  mimeType: DocumentMimeType;
  fileSize: number;
  version: number;
  downloadUrl: string;
  presignedUrl: string;
  expiresInSeconds: typeof DOCUMENT_URL_TTL_SECONDS;
}
export interface DocumentDeleteResult { id: string; facilityId: string; message: string }
/** Trusted deployment policy, never supplied by a document response. */
export interface DocumentUrlPolicy { allowHttp: boolean; allowedOrigins?: readonly string[] }
export type DocumentField = 'file' | 'facilityId' | 'docType' | 'title' | 'docNumber'
  | 'issuedDate' | 'expiresAt' | 'issuingAuthority';
export type DocumentsErrorCode = 'BAD_REQUEST' | 'UNAUTHORIZED' | 'FORBIDDEN' | 'NOT_FOUND' | 'CONFLICT'
  | 'FILE_TOO_LARGE' | 'UNSUPPORTED_MEDIA' | 'RATE_LIMITED' | 'SERVER_ERROR' | 'NETWORK_ERROR'
  | 'TIMEOUT' | 'CANCELED' | 'MALFORMED_RESPONSE' | 'UNTRUSTED_STORAGE_ORIGIN' | 'UNKNOWN';
export type DocumentMutationOutcome = 'not-sent' | 'rejected' | 'unknown';
const messages: Record<DocumentsErrorCode, string> = {
  BAD_REQUEST: 'Thông tin hồ sơ hoặc tệp không hợp lệ.',
  UNAUTHORIZED: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.',
  FORBIDDEN: 'Bạn không có quyền thực hiện thao tác với hồ sơ này.',
  NOT_FOUND: 'Không tìm thấy hồ sơ hoặc cơ sở.',
  CONFLICT: 'Hồ sơ đã thay đổi. Vui lòng tải lại để kiểm tra.',
  FILE_TOO_LARGE: 'Tệp hồ sơ không được vượt quá 10 MiB.',
  UNSUPPORTED_MEDIA: 'Chỉ chấp nhận tệp PDF, JPG hoặc PNG.',
  RATE_LIMITED: 'Có quá nhiều yêu cầu. Vui lòng chờ rồi thử lại.',
  SERVER_ERROR: 'Máy chủ chưa thể xử lý yêu cầu hồ sơ.',
  NETWORK_ERROR: 'Không thể kết nối máy chủ. Vui lòng kiểm tra kết nối.',
  TIMEOUT: 'Yêu cầu đã hết thời gian chờ.',
  CANCELED: 'Yêu cầu đã được hủy.',
  MALFORMED_RESPONSE: 'Dữ liệu hồ sơ trả về không đúng định dạng.',
  UNTRUSTED_STORAGE_ORIGIN: 'Địa chỉ lưu trữ tệp chưa được cấu hình hoặc không nằm trong danh sách tin cậy. Vui lòng liên hệ quản trị viên.',
  UNKNOWN: 'Không thể hoàn tất yêu cầu hồ sơ.',
};
export class DocumentsApiError extends Error {
  readonly code: DocumentsErrorCode;
  readonly status?: number;
  readonly field?: DocumentField;
  readonly mutationOutcome?: DocumentMutationOutcome;
  readonly requiresReconciliation: boolean;
  constructor(code: DocumentsErrorCode, options: {
    status?: number; field?: DocumentField; message?: string; mutationOutcome?: DocumentMutationOutcome;
  } = {}) {
    super(options.mutationOutcome === 'unknown'
      ? 'Chưa xác định thao tác đã hoàn tất hay chưa. Vui lòng tải lại hồ sơ để kiểm tra trước khi gửi lại.'
      : options.message ?? messages[code]);
    this.name = 'DocumentsApiError';
    this.code = code;
    this.status = options.status;
    this.field = options.field;
    this.mutationOutcome = options.mutationOutcome;
    this.requiresReconciliation = options.mutationOutcome === 'unknown';
  }
}
