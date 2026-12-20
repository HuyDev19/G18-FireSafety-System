import { Role2Select } from "../equipments/Role2Select";
import { EquipmentDateInput } from "../equipments/EquipmentDateInput";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { FacilitiesExcelDialogShell } from "./FacilitiesExcelDialogShell";
import { normalizeDocumentsError, uploadDocument } from "./documents.api";
import {
  documentTypeLabels,
  formatDocumentFileSize,
} from "./documents.presentation";
import {
  documentTypes,
  type DocumentField,
  type DocumentMutationOutcome,
  type DocumentType,
  type DocumentsApiError,
  type DocumentUploadInput,
} from "./documents.types";
import {
  validateDocumentFile,
  validateDocumentUpload,
} from "./documents.validation";
import "./facility-documents-detail.css";
import "./facility-documents-mutations.css";

type FieldErrors = Partial<Record<DocumentField, string>>;

export function FacilityDocumentUploadDialog({
  facilityId,
  disabled,
  reconciliationRequired,
  reconciling,
  onClose,
  onSuccess,
  onDenied,
  onReconciliationRequired,
  onReconcile,
}: {
  facilityId: string;
  disabled: boolean;
  reconciliationRequired: boolean;
  reconciling: boolean;
  onClose: () => void;
  onSuccess: () => void;
  onDenied: (error: DocumentsApiError) => void;
  onReconciliationRequired: (candidate: {
    title: string;
    docType: DocumentType;
    docNumber?: string;
  }) => void;
  onReconcile: () => void;
}) {
  const formId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const active = useRef<AbortController | null>(null);
  const busy = useRef(false);
  const mounted = useRef(false);
  const previousReconciliation = useRef(false);
  const [docType, setDocType] = useState<DocumentType | "">("");
  const [title, setTitle] = useState("");
  const [docNumber, setDocNumber] = useState("");
  const [issuedDate, setIssuedDate] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [issuedDateInvalid, setIssuedDateInvalid] = useState(false);
  const [expiresAtInvalid, setExpiresAtInvalid] = useState(false);
  const [issuingAuthority, setIssuingAuthority] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      active.current?.abort();
      active.current = null;
    };
  }, []);

  useEffect(() => {
    if (previousReconciliation.current && !reconciliationRequired) {
      setError("");
      setStatus("Danh sách đã được làm mới. Kiểm tra hồ sơ trước khi gửi lại.");
    }
    previousReconciliation.current = reconciliationRequired;
  }, [reconciliationRequired]);

  function setFieldError(field: DocumentField, message: string) {
    setFieldErrors((current) => ({ ...current, [field]: message }));
  }

  function chooseFile(candidate: File | undefined) {
    if (!candidate) return;
    setFile(candidate);
    setError("");
    try {
      validateDocumentFile(candidate);
      setFieldErrors((current) => ({ ...current, file: "" }));
    } catch (failure) {
      const normalized = normalizeDocumentsError(failure);
      setFieldError("file", normalized.message);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || disabled || reconciliationRequired) return;
    setError("");
    setStatus("");
    setFieldErrors({});
    if (!docType) return setFieldError("docType", "Vui lòng chọn loại hồ sơ.");
    if (issuedDateInvalid || !issuedDate)
      return setFieldError("issuedDate", "Vui lòng nhập ngày cấp hợp lệ.");

    if (expiresAtInvalid)
      return setFieldError(
        "expiresAt",
        "Vui lòng nhập ngày hết hiệu lực hợp lệ.",
      );
    if (!file) return setFieldError("file", "Vui lòng đính kèm tệp hồ sơ.");

    const input: DocumentUploadInput = {
      facilityId,
      file,
      docType,
      title,
      issuedDate: `${issuedDate}T00:00:00.000Z`,
      ...(docNumber.trim() ? { docNumber: docNumber.trim() } : {}),
      ...(expiresAt ? { expiresAt: `${expiresAt}T00:00:00.000Z` } : {}),
      ...(issuingAuthority.trim()
        ? { issuingAuthority: issuingAuthority.trim() }
        : {}),
    };
    try {
      validateDocumentUpload(input);
    } catch (failure) {
      const normalized = normalizeDocumentsError(failure);
      if (normalized.field) setFieldError(normalized.field, normalized.message);
      else setError(normalized.message);
      return;
    }

    busy.current = true;
    const controller = new AbortController();
    active.current = controller;
    setSubmitting(true);
    try {
      await uploadDocument(input, controller.signal);
      if (mounted.current && !controller.signal.aborted) onSuccess();
    } catch (failure) {
      const normalized = normalizeDocumentsError(failure);
      const outcome: DocumentMutationOutcome | undefined =
        normalized.mutationOutcome;
      if (outcome === "unknown" || normalized.code === "CONFLICT") {
        onReconciliationRequired({
          title: input.title.trim(),
          docType: input.docType,
          ...(input.docNumber === undefined
            ? {}
            : { docNumber: input.docNumber }),
        });
        if (mounted.current) {
          setStatus(
            "Kết quả chưa rõ. Làm mới danh sách không xác nhận hồ sơ đã được tạo; hãy đối chiếu thủ công trước khi gửi lại.",
          );
          setError(normalized.message);
        }
      } else if (
        normalized.code === "FORBIDDEN" ||
        normalized.code === "NOT_FOUND"
      ) {
        onDenied(normalized);
      } else if (mounted.current) {
        if (normalized.field)
          setFieldError(normalized.field, normalized.message);
        else setError(normalized.message);
      }
    } finally {
      if (active.current === controller) active.current = null;
      busy.current = false;
      if (mounted.current) setSubmitting(false);
    }
  }

  const canSubmit = !disabled && !reconciliationRequired && !submitting;
  const fileMime =
    file?.type === "application/pdf"
      ? "PDF"
      : file?.type === "image/jpeg"
        ? "JPEG"
        : file?.type === "image/png"
          ? "PNG"
          : "Định dạng chưa hỗ trợ";
  return createPortal(
    <div className="facility-document-dialog facility-document-mutation">
      <FacilitiesExcelDialogShell
        title="Tải hồ sơ điện tử lên"
        description="Bổ sung hồ sơ điện tử cho cơ sở đang xem."
        canClose={!submitting}
        busy={submitting}
        onClose={onClose}
        footer={
          <>
            <button
              type="button"
              className="documents-button"
              disabled={submitting}
              onClick={onClose}
            >
              Hủy
            </button>
            <button
              type="submit"
              form={formId}
              className="documents-button documents-button-primary"
              disabled={!canSubmit}
            >
              {submitting ? "Đang tải lên…" : "Tải hồ sơ lên"}
            </button>
          </>
        }
      >
        <form
          id={formId}
          className="documents-mutation-form"
          noValidate
          onSubmit={(event) => void submit(event)}
        >
          {status && (
            <p role="status" className="documents-mutation-status">
              {status}
            </p>
          )}
          {error && (
            <p role="alert" className="documents-mutation-error">
              {error}
            </p>
          )}
          {disabled && !reconciliationRequired && (
            <p role="status">
              Đang làm mới danh sách. Vui lòng chờ trước khi gửi.
            </p>
          )}
          {reconciliationRequired && (
            <div className="documents-mutation-reconcile" role="alert">
              <p>
                Chưa xác định được máy chủ đã lưu hồ sơ hay chưa. Làm mới danh
                sách không xác nhận kết quả; hãy đóng hộp thoại để xem hướng dẫn
                đối chiếu thủ công.
              </p>
              <button
                type="button"
                className="documents-button"
                disabled={reconciling}
                onClick={onReconcile}
              >
                {reconciling ? "Đang làm mới…" : "Làm mới để xác minh"}
              </button>
            </div>
          )}
          <div className="documents-mutation-grid">
            <div className="documents-mutation-field">
              <label htmlFor={formId + "-type"}>
                Loại hồ sơ <span aria-hidden="true">*</span>
              </label>
              <Role2Select
                id={formId + "-type"}
                label="Loại hồ sơ (bắt buộc)"
                value={docType}
                placeholder="Chọn loại hồ sơ"
                options={documentTypes.map((value) => ({
                  value,
                  label: documentTypeLabels[value],
                }))}
                disabled={submitting}
                invalid={!!fieldErrors.docType}
                describedBy={
                  fieldErrors.docType ? formId + "-type-error" : undefined
                }
                onChange={(value) => {
                  setDocType(value as DocumentType);
                  setFieldError("docType", "");
                }}
              />
              {fieldErrors.docType && (
                <p
                  id={formId + "-type-error"}
                  className="documents-mutation-field-error"
                  role="alert"
                >
                  {fieldErrors.docType}
                </p>
              )}
            </div>
            <div className="documents-mutation-field">
              <label htmlFor={formId + "-title"}>
                Tiêu đề hồ sơ <span aria-hidden="true">*</span>
              </label>
              <input
                id={formId + "-title"}
                value={title}
                maxLength={255}
                required
                disabled={submitting}
                aria-invalid={!!fieldErrors.title}
                aria-describedby={
                  fieldErrors.title ? formId + "-title-error" : undefined
                }
                onChange={(event) => setTitle(event.target.value)}
              />
              {fieldErrors.title && (
                <p
                  id={formId + "-title-error"}
                  className="documents-mutation-field-error"
                  role="alert"
                >
                  {fieldErrors.title}
                </p>
              )}
            </div>
            <div className="documents-mutation-field">
              <label htmlFor={formId + "-number"}>Số văn bản</label>
              <input
                id={formId + "-number"}
                value={docNumber}
                maxLength={100}
                disabled={submitting}
                aria-invalid={!!fieldErrors.docNumber}
                aria-describedby={
                  fieldErrors.docNumber ? formId + "-number-error" : undefined
                }
                onChange={(event) => setDocNumber(event.target.value)}
              />
              {fieldErrors.docNumber && (
                <p
                  id={formId + "-number-error"}
                  className="documents-mutation-field-error"
                  role="alert"
                >
                  {fieldErrors.docNumber}
                </p>
              )}
            </div>

            <div className="documents-mutation-field">
              <label htmlFor={formId + "-issued"}>
                Ngày cấp <span aria-hidden="true">*</span>
              </label>
              <fieldset
                disabled={submitting}
                style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
              >
                <EquipmentDateInput
                  id={formId + "-issued"}
                  name="issuedDate"
                  label="Ngày cấp"
                  value={issuedDate}
                  required
                  invalid={!!fieldErrors.issuedDate}
                  errorMessage={fieldErrors.issuedDate}
                  onChange={(value) => {
                    setIssuedDate(value);
                    setFieldError("issuedDate", "");
                  }}
                  onDraftValidityChange={setIssuedDateInvalid}
                />
              </fieldset>
            </div>

            <div className="documents-mutation-field">
              <label htmlFor={formId + "-expires"}>Ngày hết hiệu lực</label>
              <fieldset
                disabled={submitting}
                style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
              >
                <EquipmentDateInput
                  id={formId + "-expires"}
                  name="expiresAt"
                  label="Ngày hết hiệu lực"
                  value={expiresAt}
                  invalid={!!fieldErrors.expiresAt}
                  errorMessage={fieldErrors.expiresAt}
                  onChange={(value) => {
                    setExpiresAt(value);
                    setFieldError("expiresAt", "");
                  }}
                  onDraftValidityChange={setExpiresAtInvalid}
                />
              </fieldset>
            </div>

            <div className="documents-mutation-field">
              <label htmlFor={formId + "-authority"}>Cơ quan cấp</label>
              <input
                id={formId + "-authority"}
                value={issuingAuthority}
                maxLength={255}
                disabled={submitting}
                aria-invalid={!!fieldErrors.issuingAuthority}
                aria-describedby={
                  fieldErrors.issuingAuthority
                    ? formId + "-authority-error"
                    : undefined
                }
                onChange={(event) => setIssuingAuthority(event.target.value)}
              />
              {fieldErrors.issuingAuthority && (
                <p
                  id={formId + "-authority-error"}
                  className="documents-mutation-field-error"
                  role="alert"
                >
                  {fieldErrors.issuingAuthority}
                </p>
              )}
            </div>
          </div>
          <div className="documents-mutation-field">
            <label htmlFor={formId + "-file"}>
              Tệp đính kèm <span aria-hidden="true">*</span>
            </label>
            <input
              ref={fileInput}
              hidden
              style={{ display: "none" }}
              id={formId + "-file"}
              type="file"
              accept="application/pdf,image/jpeg,image/png"
              disabled={submitting}
              aria-invalid={!!fieldErrors.file}
              aria-describedby={
                fieldErrors.file
                  ? formId + "-file-error"
                  : formId + "-file-help"
              }
              onChange={(event) => {
                chooseFile(event.target.files?.[0]);
                event.currentTarget.value = "";
              }}
            />
            <button
              type="button"
              className="documents-button"
              disabled={submitting}
              onClick={() => fileInput.current?.click()}
              aria-describedby={
                fieldErrors.file
                  ? formId + "-file-error"
                  : formId + "-file-help"
              }
            >
              {file ? "Thay đổi tệp" : "Chọn tệp"}
            </button>
            <p id={formId + "-file-help"} className="documents-mutation-help">
              PDF, JPEG hoặc PNG; dung lượng tối đa 10 MB.
            </p>
            {file && (
              <div className="documents-selected-file" aria-live="polite">
                <span>
                  {file.name} · {fileMime} · {formatDocumentFileSize(file.size)}
                </span>
                <button
                  type="button"
                  className="documents-button"
                  disabled={submitting}
                  onClick={() => {
                    setFile(null);
                    setFieldErrors((current) => ({ ...current, file: "" }));
                    if (fileInput.current) fileInput.current.value = "";
                  }}
                >
                  Bỏ tệp
                </button>
              </div>
            )}
            {fieldErrors.file && (
              <p
                id={formId + "-file-error"}
                className="documents-mutation-field-error"
                role="alert"
              >
                {fieldErrors.file}
              </p>
            )}
          </div>
          <p className="documents-mutation-help">
            Trường có dấu * là bắt buộc.
          </p>
        </form>
      </FacilitiesExcelDialogShell>
    </div>,
    globalThis.document.body,
  );
}
