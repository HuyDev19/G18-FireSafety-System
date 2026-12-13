import { StorageService } from '../../common/storage/storage.service';
import { EVIDENCE_URL_TTL_SECONDS } from './violation-rules';

export interface EvidenceRecord {
  id: string;
  violationId: string;
  fileUrl: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  uploadedById: string;
  uploadedBy?: { id: string; fullName: string } | null;
  uploadedByRole: string;
  accessLevel: string;
  note: string | null;
  createdAt: Date;
}

/**
 * Chuyển bản ghi ViolationEvidence thành dữ liệu trả về cho client:
 * không lộ khóa lưu trữ gốc, thay bằng Presigned URL hiệu lực 5 phút.
 */
export async function mapEvidence(storage: StorageService, evidence: EvidenceRecord) {
  const presignedUrl = await storage.getPresignedUrl(
    evidence.fileUrl,
    EVIDENCE_URL_TTL_SECONDS,
  );
  return {
    id: evidence.id,
    violationId: evidence.violationId,
    fileName: evidence.fileName,
    fileSize: evidence.fileSize,
    mimeType: evidence.mimeType,
    uploadedBy: evidence.uploadedBy ?? { id: evidence.uploadedById, fullName: '' },
    uploadedByRole: evidence.uploadedByRole,
    uploadedAt: evidence.createdAt,
    accessLevel: evidence.accessLevel,
    note: evidence.note,
    presignedUrl,
    expiresInSeconds: EVIDENCE_URL_TTL_SECONDS,
  };
}
