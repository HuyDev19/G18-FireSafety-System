import {
  DOCUMENT_MAX_BYTES,
  DocumentsApiError,
  documentTypes,
  documentExpiryStatuses,
  documentMimeTypes,
  type DocumentField,
  type DocumentsQuery,
  type DocumentUploadInput,
  type DocumentUrlPolicy,
} from "./documents.types";
import { trustedDocumentOrigins } from "./documents.storage";

export function isDocumentUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(value)
  );
}
export function validateDocumentId(value: unknown): string {
  if (!isDocumentUuid(value))
    throw new DocumentsApiError("BAD_REQUEST", { mutationOutcome: "not-sent" });
  return value;
}
/** Check the calendar without silently rolling invalid dates into the next month. */
export function documentDateTimestamp(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match =
    /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})?)?$/.exec(
      value,
    );
  if (!match || !Number.isFinite(Date.parse(value))) return null;
  const [year, month, day] = match.slice(1, 4).map(Number),
    calendar = new Date(0);
  calendar.setUTCFullYear(year, month - 1, day);
  if (
    calendar.getUTCFullYear() !== year ||
    calendar.getUTCMonth() !== month - 1 ||
    calendar.getUTCDate() !== day ||
    Number(match[4] ?? 0) > 23 ||
    Number(match[5] ?? 0) > 59 ||
    Number(match[6] ?? 0) > 59
  )
    return null;
  return Date.parse(value);
}
export function validateDocumentsQuery(
  query: DocumentsQuery,
): DocumentsQuery & { page: number; limit: number } {
  const bad = (): never => {
    throw new DocumentsApiError("BAD_REQUEST");
  };
  if (!query || typeof query !== "object" || Array.isArray(query)) return bad();
  const {
    page = 1,
    limit = 20,
    search,
    docType,
    expiryStatus,
    expiringWithinDays,
    includeExpired,
  } = query;
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    (search !== undefined &&
      (typeof search !== "string" || Array.from(search).length > 120)) ||
    (docType !== undefined && !documentTypes.includes(docType)) ||
    (expiryStatus !== undefined &&
      !documentExpiryStatuses.includes(expiryStatus)) ||
    (expiringWithinDays !== undefined &&
      (!Number.isSafeInteger(expiringWithinDays) ||
        expiringWithinDays < 0 ||
        expiringWithinDays > 3650)) ||
    (includeExpired !== undefined && typeof includeExpired !== "boolean")
  )
    return bad();
  // Normalize only the API query; never mutate the caller's input/draft object.
  return {
    page,
    limit,
    ...(search?.trim() ? { search: search.trim() } : {}),
    ...(docType === undefined ? {} : { docType }),
    ...(expiryStatus === undefined ? {} : { expiryStatus }),
    ...(expiringWithinDays === undefined ? {} : { expiringWithinDays }),
    ...(includeExpired === undefined ? {} : { includeExpired }),
  };
}
export function validateDocumentFile(file: unknown): asserts file is File {
  const fail = (
    message: string,
    code: "BAD_REQUEST" | "FILE_TOO_LARGE" = "BAD_REQUEST",
  ): never => {
    throw new DocumentsApiError(code, {
      field: "file",
      message,
      mutationOutcome: "not-sent",
    });
  };
  if (typeof File === "undefined") return fail("Vui lòng chọn tệp hồ sơ.");
  if (!(file instanceof File)) return fail("Vui lòng chọn tệp hồ sơ.");
  if (!file.size) fail("Tệp hồ sơ không được để trống.");
  if (file.size > DOCUMENT_MAX_BYTES)
    fail("Tệp hồ sơ không được vượt quá 10 MB.", "FILE_TOO_LARGE");
  if (!documentMimeTypes.some((mime) => mime === file.type))
    fail("Chỉ chấp nhận tệp PDF, JPG hoặc PNG.");
}
export function validateDocumentUpload(input: DocumentUploadInput): void {
  const fail = (
    field: DocumentField,
    message: string,
    code: "BAD_REQUEST" | "FILE_TOO_LARGE" = "BAD_REQUEST",
  ): never => {
    throw new DocumentsApiError(code, {
      field,
      message,
      mutationOutcome: "not-sent",
    });
  };
  if (!input || typeof input !== "object")
    fail("file", "Vui lòng chọn tệp hồ sơ.");
  validateDocumentFile(input.file);
  validateDocumentId(input.facilityId);
  // UploadDocumentDto uses UUID v4; path parameters use ParseUUIDPipe without a version restriction.
  if (
    !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(
      input.facilityId,
    )
  ) {
    fail("facilityId", "Mã cơ sở không hợp lệ.");
  }
  if (!documentTypes.includes(input.docType))
    fail("docType", "Vui lòng chọn loại hồ sơ hợp lệ.");
  if (
    typeof input.title !== "string" ||
    !input.title.trim() ||
    Array.from(input.title).length > 255
  ) {
    fail("title", "Vui lòng nhập tiêu đề hồ sơ, tối đa 255 ký tự.");
  }
  for (const [field, max] of [
    ["docNumber", 100],
    ["issuingAuthority", 255],
  ] as const) {
    const value = input[field];
    if (
      value !== undefined &&
      (typeof value !== "string" || Array.from(value).length > max)
    ) {
      fail(
        field,
        field === "docNumber"
          ? "Số văn bản tối đa 100 ký tự."
          : "Cơ quan cấp tối đa 255 ký tự.",
      );
    }
  }
  const issued = documentDateTimestamp(input.issuedDate),
    expires = documentDateTimestamp(input.expiresAt);
  if (issued === null) fail("issuedDate", "Ngày cấp không hợp lệ.");
  if (input.expiresAt !== undefined && expires === null)
    fail("expiresAt", "Ngày hết hiệu lực không hợp lệ.");
  if (issued !== null && expires !== null && expires < issued)
    fail("expiresAt", "Ngày hết hiệu lực phải sau hoặc bằng ngày cấp.");
}
export function defaultDocumentUrlPolicy(): DocumentUrlPolicy {
  const allowedOrigins = trustedDocumentOrigins();
  return {
    allowHttp: allowedOrigins.some(
      (origin) => new URL(origin).protocol === "http:",
    ),
    allowedOrigins,
  };
}
