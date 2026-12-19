import type {
  DocumentType,
  DocumentExpiryStatus,
  DocumentsErrorCode,
  DocumentMimeType,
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
const documentDownloadExtensions: Record<DocumentMimeType, string> = {
  "application/pdf": ".pdf",
  "image/jpeg": ".jpg",
  "image/png": ".png",
};
const KNOWN_DOCUMENT_EXTENSIONS = new Set([
  ".pdf",
  ".doc",
  ".docx",
  ".odt",
  ".rtf",
  ".txt",
  ".md",
  ".csv",
  ".xls",
  ".xlsx",
  ".ods",
  ".ppt",
  ".pptx",
  ".odp",
  ".jpg",
  ".jpeg",
  ".png",
  ".gif",
  ".bmp",
  ".tif",
  ".tiff",
  ".webp",
  ".heic",
  ".avif",
]);
const WINDOWS_RESERVED_FILENAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
const MAX_SUGGESTED_FILENAME_LENGTH = 180;
export function suggestedDocumentFilename(
  title: string,
  mimeType: DocumentMimeType,
): string {
  let base = title
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, "")
    .trim()
    .replace(/[. ]+$/g, "");
  let extensionMatch = base.match(/\.[^.]+$/);
  while (
    extensionMatch &&
    KNOWN_DOCUMENT_EXTENSIONS.has(extensionMatch[0].toLowerCase())
  ) {
    base = base.slice(0, -extensionMatch[0].length).replace(/[. ]+$/g, "");
    extensionMatch = base.match(/\.[^.]+$/);
  }
  base = base.trim().replace(/[. ]+$/g, "");
  if (!base) base = "ho-so-dien-tu";
  const isReservedWindowsName = (value: string) =>
    WINDOWS_RESERVED_FILENAME.test(value.split(".", 1)[0].trim());
  if (isReservedWindowsName(base)) base = `_${base}`;

  const extension = documentDownloadExtensions[mimeType];
  const maxBaseLength = MAX_SUGGESTED_FILENAME_LENGTH - extension.length;
  let truncatedBase = "";
  for (const character of base) {
    if (truncatedBase.length + character.length > maxBaseLength) break;
    truncatedBase += character;
  }
  truncatedBase = truncatedBase.replace(/[. ]+$/g, "");
  if (!truncatedBase) truncatedBase = "ho-so-dien-tu";
  if (isReservedWindowsName(truncatedBase)) truncatedBase = `_${truncatedBase}`;
  if (truncatedBase.length > maxBaseLength) {
    truncatedBase = "";
    for (const character of `_${base}`) {
      if (truncatedBase.length + character.length > maxBaseLength) break;
      truncatedBase += character;
    }
    truncatedBase = truncatedBase.replace(/[. ]+$/g, "");
  }
  return `${truncatedBase}${extension}`;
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
