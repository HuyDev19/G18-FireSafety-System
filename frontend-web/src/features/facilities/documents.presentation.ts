import type {
  DocumentType,
  DocumentExpiryStatus,
  DocumentsErrorCode,
} from "./documents.types";

export const documentTypeLabels: Record<DocumentType, string> = {
  DESIGN_APPROVAL: "Thẩm duyệt thiết kế PCCC",
  ACCEPTANCE: "Nghiệm thu PCCC",
  FIRE_PLAN: "Phương án chữa cháy",
  BUSINESS_LICENSE: "Giấy phép kinh doanh",
  INSPECTION_RECORD: "Biên bản kiểm tra",
  INSURANCE: "Bảo hiểm cháy, nổ",
  OTHER: "Hồ sơ khác",
};
export const documentExpiryLabels: Record<DocumentExpiryStatus, string> = {
  NO_EXPIRY: "Không thời hạn",
  VALID: "Còn hiệu lực",
  EXPIRING_SOON: "Sắp hết hiệu lực",
  EXPIRED: "Hết hiệu lực",
};
export const documentNumberFormat = new Intl.NumberFormat("vi-VN");
const dateFormat = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "Asia/Ho_Chi_Minh",
});
const sizeFormat = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
export function formatDocumentDate(value: string): string {
  return dateFormat.format(new Date(value));
}
export function formatDocumentFileSize(bytes: number): string {
  const unit = bytes >= 1024 * 1024 ? "MB" : bytes >= 1024 ? "KB" : "B";
  return `${sizeFormat.format(bytes / (unit === "MB" ? 1024 * 1024 : unit === "KB" ? 1024 : 1))} ${unit}`;
}
export function canRetryDocuments(code: DocumentsErrorCode): boolean {
  return ![
    "BAD_REQUEST",
    "UNAUTHORIZED",
    "FORBIDDEN",
    "NOT_FOUND",
    "UNTRUSTED_STORAGE_ORIGIN",
  ].includes(code);
}
