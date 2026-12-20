import type { RoleCode } from '../../types/pccc.types';

export const violationStatuses = ['OPEN', 'OVERDUE', 'FIXING', 'RESOLVED'] as const;
export const violationSeverities = ['MINOR', 'MAJOR', 'CRITICAL'] as const;
export type ViolationStatus = (typeof violationStatuses)[number];
export type ViolationSeverity = (typeof violationSeverities)[number];
export type EvidenceAccessLevel = 'OFFICER_ONLY' | 'OFFICER_AND_OWNER' | 'PUBLIC_AUDIT';
export interface ViolationFacility { id: string; code: string; name: string; district: string }
export interface FacilityViolation {
  id: string;
  facilityId: string;
  inspectionId: string | null;
  description: string;
  severity: ViolationSeverity;
  legalBasis: string | null;
  actionTaken: string | null;
  deadline: string;
  status: ViolationStatus;
  resolvedAt: string | null;
  resolutionNote: string | null;
  createdAt: string;
  updatedAt: string;
  facility: ViolationFacility;
}
export interface ViolationEvidenceUploader { id: string; fullName: string }
export interface ViolationEvidence {
  id: string;
  violationId: string;
  fileName: string;
  fileSize: number;
  mimeType: 'image/jpeg' | 'image/png';
  uploadedBy: ViolationEvidenceUploader;
  uploadedByRole: RoleCode;
  uploadedAt: string;
  accessLevel: EvidenceAccessLevel;
  note: string | null;
  presignedUrl: string;
  expiresInSeconds: number;
}
export interface FacilityViolationDetail extends FacilityViolation { evidences: ViolationEvidence[] }
export interface ViolationQuery {
  facilityId: string;
  status?: ViolationStatus;
  severity?: ViolationSeverity;
  page?: number;
  limit?: number;
}
export interface ViolationPagination { page: number; limit: number; total: number; totalPages: number }
export interface FacilityViolationsPage { data: FacilityViolation[]; meta: ViolationPagination }
export interface ViolationUploadInput { file: File; note?: string }
export interface ViolationUploadResult { evidence: ViolationEvidence; violationStatus: ViolationStatus }
/** Trusted deployment configuration, never a value taken from an API response. */
export interface ViolationUrlPolicy { allowHttp: boolean; allowedOrigins?: readonly string[] }
export type ViolationErrorCode = 'BAD_REQUEST' | 'UNAUTHORIZED' | 'FORBIDDEN' | 'NOT_FOUND'
  | 'FILE_TOO_LARGE' | 'RATE_LIMITED' | 'SERVER_ERROR' | 'NETWORK_ERROR' | 'TIMEOUT'
  | 'CANCELED' | 'MALFORMED_RESPONSE' | 'UNKNOWN';
export type ViolationMutationOutcome = 'not-sent' | 'rejected' | 'unknown';
const messages: Record<ViolationErrorCode, string> = {
  BAD_REQUEST: 'Thông tin vi phạm hoặc tệp gửi lên không hợp lệ.',
  UNAUTHORIZED: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.',
  FORBIDDEN: 'Bạn không có quyền thực hiện thao tác với vi phạm này.',
  NOT_FOUND: 'Không tìm thấy vi phạm hoặc cơ sở.',
  FILE_TOO_LARGE: 'Ảnh minh chứng không được vượt quá 10 MB.',
  RATE_LIMITED: 'Có quá nhiều yêu cầu. Vui lòng chờ rồi thử lại.',
  SERVER_ERROR: 'Máy chủ chưa thể xử lý yêu cầu vi phạm.',
  NETWORK_ERROR: 'Không thể kết nối máy chủ. Vui lòng kiểm tra kết nối.',
  TIMEOUT: 'Yêu cầu đã hết thời gian chờ.',
  CANCELED: 'Yêu cầu đã được hủy.',
  MALFORMED_RESPONSE: 'Dữ liệu vi phạm trả về không đúng định dạng.',
  UNKNOWN: 'Không thể hoàn tất yêu cầu vi phạm.',
};
export class ViolationApiError extends Error {
  readonly code: ViolationErrorCode;
  readonly status?: number;
  readonly field?: 'file' | 'note';
  readonly mutationOutcome?: ViolationMutationOutcome;
  readonly requiresReconciliation: boolean;
  constructor(code: ViolationErrorCode, options: {
    status?: number; field?: 'file' | 'note'; message?: string; mutationOutcome?: ViolationMutationOutcome;
  } = {}) {
    const uncertain = options.mutationOutcome === 'unknown';
    super(uncertain
      ? 'Chưa xác định ảnh đã được lưu hay chưa. Vui lòng tải lại chi tiết vi phạm để kiểm tra trước khi gửi lại.'
      : options.message ?? messages[code]);
    this.name = 'ViolationApiError';
    this.code = code;
    this.status = options.status;
    this.field = options.field;
    this.mutationOutcome = options.mutationOutcome;
    this.requiresReconciliation = uncertain;
  }
}
export type ViolationResource<T> =
  | { status: 'idle' | 'loading' | 'canceled'; data: null; error: null }
  | { status: 'success' | 'empty'; data: T; error: null }
  | { status: 'error'; data: null; error: ViolationApiError };
