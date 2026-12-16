import { StorageService } from '../../common/storage/storage.service';
import { computeDocumentExpiry, DOCUMENT_URL_TTL_SECONDS } from './document-rules';

export interface DocumentRecord {
  id: string;
  facilityId: string;
  docType: string;
  title: string;
  docNumber: string | null;
  issuedDate: Date;
  expiresAt: Date | null;
  issuingAuthority: string | null;
  fileUrl: string;
  mimeType: string;
  fileSize: number;
  version: number;
  uploadedBy: string | null;
  createdAt: Date;
  facility?: {
    id: string;
    code: string;
    name: string;
    district: string;
  };
}

/**
 * Chuyển bản ghi Document thành DTO trả về cho client:
 * Ẩn khóa lưu trữ nội bộ `fileUrl` và cấp Presigned URL có thời hạn 5 phút.
 */
export async function mapDocument(
  storage: StorageService,
  doc: DocumentRecord,
  now: Date = new Date(),
) {
  const presignedUrl = await storage.getPresignedUrl(doc.fileUrl, DOCUMENT_URL_TTL_SECONDS);
  const expiryInfo = computeDocumentExpiry(doc.expiresAt, now);

  return {
    id: doc.id,
    facilityId: doc.facilityId,
    docType: doc.docType,
    title: doc.title,
    docNumber: doc.docNumber,
    issuedDate: doc.issuedDate,
    expiresAt: doc.expiresAt,
    issuingAuthority: doc.issuingAuthority,
    mimeType: doc.mimeType,
    fileSize: doc.fileSize,
    version: doc.version,
    uploadedBy: doc.uploadedBy,
    createdAt: doc.createdAt,
    ...expiryInfo,
    presignedUrl,
    expiresInSeconds: DOCUMENT_URL_TTL_SECONDS,
    ...(doc.facility ? { facility: doc.facility } : {}),
  };
}
