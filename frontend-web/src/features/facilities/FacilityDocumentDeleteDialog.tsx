import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FacilitiesExcelDialogShell } from "./FacilitiesExcelDialogShell";
import { deleteDocument, normalizeDocumentsError } from "./documents.api";
import {
  documentTypeLabels,
  formatDocumentFileSize,
} from "./documents.presentation";
import type { DocumentListItem } from "./useFacilityDocuments";
import type { DocumentsApiError } from "./documents.types";
import "./facility-documents-detail.css";
import "./facility-documents-mutations.css";

export function FacilityDocumentDeleteDialog({
  facilityId,
  document,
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
  document: DocumentListItem;
  disabled: boolean;
  reconciliationRequired: boolean;
  reconciling: boolean;
  onClose: () => void;
  onSuccess: () => void;
  onDenied: (error: DocumentsApiError) => void;
  onReconciliationRequired: (document: DocumentListItem) => void;
  onReconcile: () => void;
}) {
  const id = useId();
  const active = useRef<AbortController | null>(null);
  const busy = useRef(false);
  const mounted = useRef(false);
  const previousReconciliation = useRef(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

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
      setStatus(
        "Danh sách đã được làm mới. Kiểm tra trạng thái hồ sơ trước khi xóa lại.",
      );
    }
    previousReconciliation.current = reconciliationRequired;
  }, [reconciliationRequired]);

  async function confirmDelete() {
    if (busy.current || disabled || reconciliationRequired) return;
    busy.current = true;
    const controller = new AbortController();
    active.current = controller;
    setDeleting(true);
    setError("");
    setStatus("");
    try {
      await deleteDocument(facilityId, document.id, controller.signal);
      if (mounted.current && !controller.signal.aborted) onSuccess();
    } catch (failure) {
      const normalized = normalizeDocumentsError(failure);
      if (
        normalized.mutationOutcome === "unknown" ||
        normalized.code === "CONFLICT"
      ) {
        onReconciliationRequired(document);
        if (mounted.current) {
          setStatus(
            "Kết quả chưa rõ. Làm mới danh sách không xác nhận trạng thái xóa; hãy đóng hộp thoại để xác minh theo mã hồ sơ.",
          );
          setError(normalized.message);
        }
      } else if (
        normalized.code === "FORBIDDEN" ||
        normalized.code === "NOT_FOUND"
      ) {
        onDenied(normalized);
      } else if (mounted.current) setError(normalized.message);
    } finally {
      if (active.current === controller) active.current = null;
      busy.current = false;
      if (mounted.current) setDeleting(false);
    }
  }

  const canDelete = !disabled && !reconciliationRequired && !deleting;
  return createPortal(
    <div className="facility-document-dialog facility-document-mutation">
      <FacilitiesExcelDialogShell
        title="Xác nhận xóa hồ sơ"
        description="Kiểm tra kỹ hồ sơ được chọn trước khi xác nhận thao tác."
        canClose={!deleting}
        busy={deleting}
        onClose={onClose}
        footer={
          <>
            <button
              type="button"
              className="documents-button"
              disabled={deleting}
              onClick={onClose}
            >
              Hủy
            </button>
            <button
              type="button"
              className="documents-button documents-button-danger"
              disabled={!canDelete}
              onClick={() => void confirmDelete()}
            >
              {deleting ? "Đang xóa…" : "Xác nhận xóa"}
            </button>
          </>
        }
      >
        <div className="documents-delete-summary">
          <h3>{document.title}</h3>
          <dl>
            <div>
              <dt>Loại hồ sơ</dt>
              <dd>{documentTypeLabels[document.docType]}</dd>
            </div>
            <div>
              <dt>Số văn bản</dt>
              <dd>{document.docNumber?.trim() || "Chưa cập nhật"}</dd>
            </div>
            <div>
              <dt>Phiên bản</dt>
              <dd>{document.version}</dd>
            </div>
            <div>
              <dt>Tệp</dt>
              <dd>
                {document.mimeType === "application/pdf"
                  ? "PDF"
                  : document.mimeType === "image/jpeg"
                    ? "JPEG"
                    : "PNG"}{" "}
                · {formatDocumentFileSize(document.fileSize)}
              </dd>
            </div>
          </dl>
        </div>
        <p className="documents-mutation-warning">
          Thao tác này xóa hồ sơ khỏi hệ thống và không thể hoàn tác.
        </p>
        {status && (
          <p role="status" className="documents-mutation-status">
            {status}
          </p>
        )}
        {error && (
          <p
            id={id + "-error"}
            role="alert"
            className="documents-mutation-error"
          >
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
              Chưa xác định được máy chủ đã xóa hồ sơ hay chưa. Làm mới danh
              sách không xác nhận trạng thái; hãy đóng hộp thoại để xác minh
              theo mã hồ sơ.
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
      </FacilitiesExcelDialogShell>
    </div>,
    globalThis.document.body,
  );
}
