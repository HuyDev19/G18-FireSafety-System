import { useEffect, useId, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, RefreshCw, Upload } from "lucide-react";
import {
  useDocumentsSession,
  useFacilityDocuments,
} from "./useFacilityDocuments";
import { FacilityDocumentsFilters } from "./FacilityDocumentsFilters";
import { FacilityDocumentsList } from "./FacilityDocumentsList";
import { FacilityDocumentDetailDialog } from "./FacilityDocumentDetailDialog";
import { FacilityDocumentDeleteDialog } from "./FacilityDocumentDeleteDialog";
import { FacilityDocumentUploadDialog } from "./FacilityDocumentUploadDialog";
import {
  canMutateDocuments,
  getDocument,
  normalizeDocumentsError,
} from "./documents.api";
import {
  canRetryDocuments,
  documentNumberFormat,
  documentTypeLabels,
} from "./documents.presentation";
import type {
  DocumentType,
  DocumentExpiryStatus,
  DocumentsApiError,
} from "./documents.types";
import type { DocumentListItem } from "./useFacilityDocuments";
import "./facility-documents.css";

export interface FacilityDocumentsPanelProps {
  facilityId: string;
  active?: boolean;
  navigationKey?: string;
}
type ReconciliationSubject =
  | { kind: "upload"; title: string; docType: DocumentType; docNumber?: string }
  | { kind: "delete"; document: DocumentListItem };
interface MutationNotice {
  kind: "status" | "alert";
  phase:
    | "refreshing"
    | "reconciling"
    | "done"
    | "refreshFailed"
    | "reconcileFailed";
  requestVersion: number;
  dataRevision: number;
  message: string;
}
interface Reconciliation {
  subject: ReconciliationSubject;
  requestVersion: number;
  dataRevision: number;
  listRefreshed: boolean;
  manualAcknowledged: boolean;
  verification: "idle" | "loading" | "exists" | "error";
}
/** Independently mountable; the integrating tab must explicitly activate fetching. */
export function FacilityDocumentsPanel({
  facilityId,
  active = false,
  navigationKey = "",
}: FacilityDocumentsPanelProps) {
  const owner = useDocumentsSession();
  const boundary = useRef({ owner, facilityId, revision: 0 });
  if (
    boundary.current.owner !== owner ||
    boundary.current.facilityId !== facilityId
  ) {
    boundary.current = {
      owner,
      facilityId,
      revision: boundary.current.revision + 1,
    };
  }
  // Session/facility changes clear query drafts too, without putting credentials into a React key.
  return (
    <DocumentsContent
      key={boundary.current.revision}
      facilityId={facilityId}
      active={active}
      navigationKey={navigationKey}
      canMutate={canMutateDocuments(owner.user?.role)}
    />
  );
}
function DocumentsContent({
  facilityId,
  active,
  navigationKey,
  canMutate,
}: Required<FacilityDocumentsPanelProps> & { canMutate: boolean }) {
  const id = useId();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DocumentListItem | null>(
    null,
  );
  const [reconciliation, setReconciliation] = useState<Reconciliation | null>(
    null,
  );
  const [mutationNotice, setMutationNotice] = useState<MutationNotice | null>(
    null,
  );
  const verificationController = useRef<AbortController | null>(null);
  useEffect(() => {
    if (!active) {
      setSelectedId(null);
      setUploadOpen(false);
      setDeleteTarget(null);
      verificationController.current?.abort();
      verificationController.current = null;
      setReconciliation((current) =>
        current?.verification === "loading"
          ? { ...current, verification: "idle" }
          : current,
      );
    }
  }, [active]);
  useEffect(
    () => () => {
      verificationController.current?.abort();
      verificationController.current = null;
    },
    [],
  );
  const trigger = useRef<HTMLButtonElement | null>(null);
  const deleteTrigger = useRef<HTMLButtonElement | null>(null);
  const panel = useRef<HTMLElement>(null);
  const [search, setSearch] = useState("");
  const [committedSearch, setCommittedSearch] = useState("");
  const [composing, setComposing] = useState(false);
  const [filters, setFilters] = useState<{
    docType: DocumentType | "";
    expiryStatus: DocumentExpiryStatus | "";
    page: number;
  }>({ docType: "", expiryStatus: "", page: 1 });
  useEffect(() => {
    if (!active || composing) return;
    const timer = window.setTimeout(
      () => setCommittedSearch(search.trim()),
      300,
    );
    return () => window.clearTimeout(timer);
  }, [active, search, composing]);
  const pendingSearch = composing || search.trim() !== committedSearch;
  const list = useFacilityDocuments(
    facilityId,
    {
      page: filters.page,
      limit: 20,
      search: committedSearch || undefined,
      docType: filters.docType || undefined,
      expiryStatus: filters.expiryStatus || undefined,
    },
    active && !pendingSearch,
    navigationKey,
  );
  const targetPage = list.data
    ? Math.max(1, Math.min(list.data.meta.page, list.data.meta.totalPages))
    : filters.page;
  const correctingPage = !!list.data && targetPage !== filters.page;
  useEffect(() => {
    if (correctingPage)
      setFilters((current) => ({ ...current, page: targetPage }));
  }, [correctingPage, targetPage]);
  const data = correctingPage ? null : list.data;
  const busy = pendingSearch || correctingPage || list.status === "loading";
  const mutationReady =
    canMutate &&
    !!list.data &&
    !busy &&
    !list.refreshing &&
    (list.status === "success" || list.status === "empty") &&
    !reconciliation;
  const filtered = !!(search.trim() || filters.docType || filters.expiryStatus);
  const clearSearch = () => {
    setSearch("");
    setCommittedSearch("");
    setComposing(false);
    setFilters((current) => ({ ...current, page: 1 }));
  };
  const clearFilters = () => {
    clearSearch();
    setFilters({ docType: "", expiryStatus: "", page: 1 });
  };
  const loadingLabel = pendingSearch
    ? "Đang chờ tìm kiếm…"
    : list.refreshing
      ? "Đang làm mới hồ sơ…"
      : "Đang tải hồ sơ…";
  const error = list.error;
  const visibleMutationNotice: MutationNotice | null = reconciliation
    ? mutationNotice?.kind === "alert" &&
      (mutationNotice.phase === "reconciling" ||
        mutationNotice.phase === "reconcileFailed")
      ? mutationNotice
      : {
          requestVersion: reconciliation.requestVersion,
          dataRevision: reconciliation.dataRevision,
          kind: "alert",
          phase:
            mutationNotice?.phase === "refreshFailed"
              ? "reconcileFailed"
              : "reconciling",
          message:
            "Chưa xác định được kết quả thao tác. Vui lòng làm mới và kiểm tra danh sách hồ sơ trước khi thực hiện lại.",
        }
    : mutationNotice;
  function closeDetail() {
    setSelectedId(null);
    window.requestAnimationFrame(() =>
      (trigger.current?.isConnected ? trigger.current : panel.current)?.focus({
        preventScroll: true,
      }),
    );
  }
  function closeDelete() {
    setDeleteTarget(null);
    window.requestAnimationFrame(() =>
      (deleteTrigger.current?.isConnected
        ? deleteTrigger.current
        : panel.current
      )?.focus({ preventScroll: true }),
    );
  }
  function requireReconciliation(subject: ReconciliationSubject) {
    const baseline = {
      requestVersion: list.requestVersion,
      dataRevision: list.dataRevision,
    };
    setReconciliation({
      subject,
      ...baseline,
      listRefreshed: false,
      manualAcknowledged: false,
      verification: "idle",
    });
    setMutationNotice({
      ...baseline,
      kind: "alert",
      phase: "reconciling",
      message:
        "Yêu cầu đã được gửi nhưng chưa nhận được kết quả xác nhận. Làm mới danh sách không đủ để xác định thao tác đã hoàn tất.",
    });
    setUploadOpen(false);
    setDeleteTarget(null);
    window.requestAnimationFrame(() =>
      panel.current?.focus({ preventScroll: true }),
    );
    list.refresh();
  }
  function refreshForReconciliation() {
    if (!reconciliation || list.refreshing) return;
    const baseline = {
      requestVersion: list.requestVersion,
      dataRevision: list.dataRevision,
    };
    setReconciliation((current) =>
      current ? { ...current, ...baseline, listRefreshed: false } : current,
    );
    setMutationNotice({
      ...baseline,
      kind: "alert",
      phase: "reconciling",
      message:
        "Đang làm mới danh sách. Kết quả này không xác nhận mutation; vẫn cần đối chiếu thủ công.",
    });
    list.refresh();
  }
  async function verifyDeletion() {
    const pending = reconciliation;
    if (
      !active ||
      !pending ||
      pending.subject.kind !== "delete" ||
      verificationController.current
    )
      return;
    const target = pending.subject.document;
    const controller = new AbortController();
    verificationController.current = controller;
    setReconciliation((current) =>
      current === pending ? { ...current, verification: "loading" } : current,
    );
    try {
      await getDocument(facilityId, target.id, controller.signal);
      if (controller.signal.aborted) return;
      setReconciliation((current) =>
        current?.subject.kind === "delete" &&
        current.subject.document.id === target.id
          ? { ...current, verification: "exists" }
          : current,
      );
      setMutationNotice({
        requestVersion: list.requestVersion,
        dataRevision: list.dataRevision,
        kind: "alert",
        phase: "reconciling",
        message:
          "Hồ sơ vẫn tồn tại theo truy vấn mã hồ sơ. Yêu cầu xóa ban đầu vẫn có thể hoàn tất muộn; hãy đối chiếu thủ công trước khi cho phép thử lại.",
      });
    } catch (failure) {
      const error = normalizeDocumentsError(failure);
      if (controller.signal.aborted || error.code === "CANCELED") return;
      if (error.code === "NOT_FOUND") {
        setReconciliation((current) =>
          current?.subject.kind === "delete" &&
          current.subject.document.id === target.id
            ? null
            : current,
        );
        refreshAfterMutation(
          "Đã xác minh theo mã hồ sơ: hồ sơ không còn tồn tại. Đang làm mới danh sách.",
        );
      } else {
        setReconciliation((current) =>
          current?.subject.kind === "delete" &&
          current.subject.document.id === target.id
            ? { ...current, verification: "error" }
            : current,
        );
        setMutationNotice({
          requestVersion: list.requestVersion,
          dataRevision: list.dataRevision,
          kind: "alert",
          phase: "reconciling",
          message:
            "Chưa thể xác minh hồ sơ theo mã. Kết quả thao tác vẫn chưa rõ; hãy thử xác minh lại.",
        });
      }
    } finally {
      if (verificationController.current === controller)
        verificationController.current = null;
    }
  }
  function allowRetryAfterManualReconciliation() {
    if (
      !reconciliation ||
      !reconciliation.manualAcknowledged ||
      reconciliation.verification === "loading" ||
      !reconciliation.listRefreshed ||
      list.refreshing ||
      (list.status !== "success" && list.status !== "empty")
    )
      return;
    setReconciliation(null);
    setMutationNotice({
      requestVersion: list.requestVersion,
      dataRevision: list.dataRevision,
      kind: "status",
      phase: "done",
      message:
        "Đã cho phép thao tác lại sau khi đối chiếu thủ công. Yêu cầu trước vẫn có thể hoàn tất muộn.",
    });
  }
  function refreshAfterMutation(message: string) {
    const baseline = {
      requestVersion: list.requestVersion,
      dataRevision: list.dataRevision,
    };
    setMutationNotice({
      ...baseline,
      kind: "status",
      phase: "refreshing",
      message,
    });
    list.refresh();
  }
  function mutationDenied(apiError: DocumentsApiError) {
    setUploadOpen(false);
    setDeleteTarget(null);
    setMutationNotice({
      requestVersion: list.requestVersion,
      dataRevision: list.dataRevision,
      kind: "alert",
      phase: "done",
      message: apiError.message,
    });
    list.refresh();
  }
  function uploadSucceeded() {
    setUploadOpen(false);
    refreshAfterMutation("Tải hồ sơ lên thành công. Đang làm mới danh sách.");
  }
  function deleteSucceeded() {
    setDeleteTarget(null);
    deleteTrigger.current = null;
    window.requestAnimationFrame(() =>
      panel.current?.focus({ preventScroll: true }),
    );
    refreshAfterMutation("Xóa hồ sơ thành công. Đang làm mới danh sách.");
  }
  useEffect(() => {
    if (reconciliation && list.requestVersion > reconciliation.requestVersion) {
      if (list.dataRevision > reconciliation.dataRevision) {
        setReconciliation((current) =>
          current
            ? {
                ...current,
                requestVersion: list.requestVersion,
                dataRevision: list.dataRevision,
                listRefreshed: true,
              }
            : current,
        );
        setMutationNotice({
          requestVersion: list.requestVersion,
          dataRevision: list.dataRevision,
          kind: "alert",
          phase: "reconciling",
          message:
            "Danh sách đã được làm mới nhưng không xác nhận kết quả mutation. Đối chiếu thủ công trước khi cho phép gửi lại.",
        });
      } else if (
        list.status === "error" &&
        !list.refreshing &&
        mutationNotice?.phase !== "reconcileFailed"
      ) {
        setMutationNotice({
          ...reconciliation,
          kind: "alert",
          phase: "reconcileFailed",
          message:
            "Chưa làm mới được danh sách. Thao tác vẫn bị khóa; hãy thử làm mới lại trước khi gửi tiếp.",
        });
      }
    }
    if (
      mutationNotice?.phase === "refreshing" &&
      list.requestVersion > mutationNotice.requestVersion
    ) {
      if (list.dataRevision > mutationNotice.dataRevision) {
        setMutationNotice({
          requestVersion: list.requestVersion,
          dataRevision: list.dataRevision,
          kind: "status",
          phase: "done",
          message: mutationNotice.message.replace(
            "Đang làm mới danh sách.",
            "Danh sách đã được cập nhật.",
          ),
        });
      } else if (list.status === "error" && !list.refreshing) {
        setMutationNotice({
          ...mutationNotice,
          kind: "alert",
          phase: "refreshFailed",
          message: mutationNotice.message.replace(
            "Đang làm mới danh sách.",
            "Tuy nhiên, chưa làm mới được danh sách. Dữ liệu đang hiển thị có thể cũ.",
          ),
        });
      }
    }
  }, [
    reconciliation,
    mutationNotice,
    list.requestVersion,
    list.dataRevision,
    list.status,
    list.refreshing,
  ]);
  if (!active) return null;
  return (
    <section
      ref={panel}
      tabIndex={-1}
      className="facility-documents"
      aria-labelledby={id + "-title"}
    >
      <header className="documents-heading">
        <div>
          <h2 id={id + "-title"}>Hồ sơ điện tử</h2>
          <p role="status" aria-live="polite">
            {busy
              ? loadingLabel
              : data
                ? `${documentNumberFormat.format(data.meta.total)} hồ sơ${filtered ? " phù hợp bộ lọc" : " của cơ sở"}`
                : "Quản lý hồ sơ pháp lý và thời hạn hiệu lực."}
          </p>
        </div>
        <div className="documents-heading-actions">
          <button
            type="button"
            className="documents-button"
            aria-label="Làm mới danh sách hồ sơ"
            aria-disabled={
              busy || list.status === "idle" || error?.code === "UNAUTHORIZED"
            }
            onClick={() => {
              if (
                !busy &&
                list.status !== "idle" &&
                error?.code !== "UNAUTHORIZED"
              )
                list.refresh();
            }}
          >
            <RefreshCw size={18} strokeWidth={1.75} aria-hidden="true" />
            Làm mới
          </button>
          {canMutate && (
            <button
              type="button"
              className="documents-button documents-button-primary"
              disabled={!mutationReady}
              onClick={() => {
                if (mutationReady) setUploadOpen(true);
              }}
            >
              <Upload size={18} strokeWidth={1.75} aria-hidden="true" />
              Tải hồ sơ lên
            </button>
          )}
        </div>
      </header>
      {visibleMutationNotice && (
        <div
          className={
            "documents-mutation-banner documents-mutation-banner-" +
            visibleMutationNotice.kind
          }
          role={visibleMutationNotice.kind === "alert" ? "alert" : "status"}
          aria-live={
            visibleMutationNotice.kind === "alert" ? "assertive" : "polite"
          }
        >
          <p>{visibleMutationNotice.message}</p>
          {visibleMutationNotice.phase === "reconcileFailed" && (
            <button
              type="button"
              className="documents-button"
              disabled={list.refreshing}
              onClick={refreshForReconciliation}
            >
              Làm mới để xác minh
            </button>
          )}
          {visibleMutationNotice.phase === "refreshFailed" && (
            <button
              type="button"
              className="documents-button"
              disabled={busy || list.refreshing}
              onClick={() =>
                refreshAfterMutation(
                  "Thao tác đã thành công. Đang làm mới danh sách.",
                )
              }
            >
              Làm mới danh sách
            </button>
          )}
          {reconciliation && (
            <div className="documents-reconciliation-controls">
              <p>
                {reconciliation.subject.kind === "upload"
                  ? `Hồ sơ dự kiến: ${reconciliation.subject.title} · ${documentTypeLabels[reconciliation.subject.docType]}${reconciliation.subject.docNumber ? ` · Số ${reconciliation.subject.docNumber}` : ""}. Danh sách có thể bị lọc hoặc phân trang; không thể kết luận hồ sơ chưa được tạo chỉ vì không thấy tại đây.`
                  : `Hồ sơ cần đối chiếu: ${reconciliation.subject.document.title} · ${reconciliation.subject.document.id}.`}
              </p>
              {reconciliation.subject.kind === "delete" && (
                <button
                  type="button"
                  className="documents-button"
                  disabled={reconciliation.verification === "loading"}
                  onClick={() => void verifyDeletion()}
                >
                  {reconciliation.verification === "loading"
                    ? "Đang xác minh mã hồ sơ…"
                    : "Xác minh hồ sơ theo mã"}
                </button>
              )}
              {reconciliation.verification === "exists" && (
                <p role="status">
                  Truy vấn chi tiết hiện thấy hồ sơ. Điều này không loại trừ
                  việc yêu cầu xóa ban đầu hoàn tất muộn.
                </p>
              )}
              {reconciliation.listRefreshed && (
                <label className="documents-reconciliation-ack">
                  <input
                    type="checkbox"
                    checked={reconciliation.manualAcknowledged}
                    onChange={(event) =>
                      setReconciliation((current) =>
                        current
                          ? {
                              ...current,
                              manualAcknowledged: event.target.checked,
                            }
                          : current,
                      )
                    }
                  />
                  Tôi đã đối chiếu thủ công và chấp nhận nguy cơ yêu cầu trước
                  hoàn tất muộn hoặc hồ sơ tải lên bị trùng.
                </label>
              )}
              <button
                type="button"
                className="documents-button documents-button-danger"
                disabled={
                  !reconciliation.listRefreshed ||
                  !reconciliation.manualAcknowledged ||
                  reconciliation.verification === "loading" ||
                  list.refreshing ||
                  (list.status !== "success" && list.status !== "empty")
                }
                onClick={allowRetryAfterManualReconciliation}
              >
                Cho phép thử lại sau khi đối chiếu
              </button>
            </div>
          )}
        </div>
      )}
      <FacilityDocumentsFilters
        id={id}
        search={search}
        docType={filters.docType}
        expiryStatus={filters.expiryStatus}
        onSearch={(value) => {
          setSearch(value);
          setFilters((current) => ({ ...current, page: 1 }));
        }}
        onCompositionStart={() => setComposing(true)}
        onCompositionEnd={() => setComposing(false)}
        onType={(docType) =>
          setFilters((current) => ({ ...current, docType, page: 1 }))
        }
        onExpiry={(expiryStatus) =>
          setFilters((current) => ({ ...current, expiryStatus, page: 1 }))
        }
        onClearSearch={clearSearch}
        onClear={clearFilters}
      />
      <div className="documents-results" aria-busy={busy}>
        {error && !busy && (
          <div
            className={data ? "documents-warning" : "documents-state"}
            role="alert"
          >
            <p>
              {data
                ? "Chưa làm mới được hồ sơ. Đang hiển thị kết quả từ lần tải trước. "
                : ""}
              {error.message}
            </p>
            {canRetryDocuments(error.code) && (
              <button
                type="button"
                className="documents-button"
                onClick={list.retry}
              >
                Thử lại danh sách
              </button>
            )}
          </div>
        )}
        {data?.data.length ? (
          <FacilityDocumentsList
            rows={data.data}
            canDelete={canMutate}
            mutationsDisabled={!mutationReady}
            onView={(documentId, button) => {
              trigger.current = button;
              setSelectedId(documentId);
            }}
            onDelete={(row, button) => {
              if (mutationReady) {
                deleteTrigger.current = button;
                setDeleteTarget(row);
              }
            }}
          />
        ) : busy ? (
          <div className="documents-state" aria-hidden="true">
            {loadingLabel}
          </div>
        ) : data && !error ? (
          <div className="documents-state">
            <h3>
              {filtered
                ? "Không tìm thấy hồ sơ phù hợp"
                : "Cơ sở chưa có hồ sơ điện tử"}
            </h3>
            <p>
              {filtered
                ? "Thử thay đổi từ khóa hoặc bộ lọc."
                : "Hồ sơ được bổ sung sẽ hiển thị tại đây."}
            </p>
          </div>
        ) : null}
      </div>
      <nav
        className="documents-pagination"
        aria-label="Phân trang hồ sơ"
        hidden={!busy && !data?.meta.totalPages}
      >
        <span>
          {data
            ? `Trang ${documentNumberFormat.format(data.meta.page)} / ${documentNumberFormat.format(data.meta.totalPages)}`
            : "Đang tải phân trang…"}
        </span>
        <div>
          <button
            type="button"
            className="documents-button"
            aria-disabled={busy || !data || data.meta.page <= 1}
            onClick={() => {
              if (!busy && data && data.meta.page > 1)
                setFilters((current) => ({
                  ...current,
                  page: current.page - 1,
                }));
            }}
          >
            <ChevronLeft size={16} aria-hidden="true" />
            Trước
          </button>
          <button
            type="button"
            className="documents-button"
            aria-disabled={
              busy || !data || data.meta.page >= data.meta.totalPages
            }
            onClick={() => {
              if (!busy && data && data.meta.page < data.meta.totalPages)
                setFilters((current) => ({
                  ...current,
                  page: current.page + 1,
                }));
            }}
          >
            Sau
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
      </nav>
      {active && selectedId && (
        <FacilityDocumentDetailDialog
          key={selectedId}
          facilityId={facilityId}
          documentId={selectedId}
          onClose={closeDetail}
        />
      )}
      {active && uploadOpen && (
        <FacilityDocumentUploadDialog
          facilityId={facilityId}
          disabled={!mutationReady}
          reconciliationRequired={!!reconciliation}
          reconciling={list.refreshing}
          onClose={() => setUploadOpen(false)}
          onSuccess={uploadSucceeded}
          onDenied={mutationDenied}
          onReconciliationRequired={(candidate) =>
            requireReconciliation({ kind: "upload", ...candidate })
          }
          onReconcile={refreshForReconciliation}
        />
      )}
      {active && deleteTarget && (
        <FacilityDocumentDeleteDialog
          facilityId={facilityId}
          document={deleteTarget}
          disabled={!mutationReady}
          reconciliationRequired={!!reconciliation}
          reconciling={list.refreshing}
          onClose={closeDelete}
          onSuccess={deleteSucceeded}
          onDenied={mutationDenied}
          onReconciliationRequired={(document) =>
            requireReconciliation({ kind: "delete", document })
          }
          onReconcile={refreshForReconciliation}
        />
      )}
    </section>
  );
}
