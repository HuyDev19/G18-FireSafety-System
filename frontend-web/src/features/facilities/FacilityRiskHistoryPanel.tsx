import { Link } from "react-router-dom";
import { useAuthStore } from "../../stores/useAuthStore";
import { useEffect, useId, useRef, useState } from "react";
import { AlertCircle, Check, Copy } from "lucide-react";
import type {
  FacilitiesErrorCode,
  FacilityRiskHistory,
} from "./facilities.types";
import type { FacilitiesApiError } from "./facilities.api";
import type { FacilityRiskHistoryResource } from "./useFacilityRiskHistory";

const eventLabels = new Map<string, string>([
  ["FACILITY_CREATED", "Khởi tạo hồ sơ cơ sở"],
  ["FACILITY_UPDATED", "Cập nhật loại hình hoặc quy mô cơ sở"],
  ["MANUAL_OVERRIDE_RELEASED", "Gỡ ghi đè điểm rủi ro thủ công"],
  ["INCIDENT_REPORTED", "Ghi nhận sự cố cháy nổ"],
  ["INSPECTION_APPROVED", "Duyệt biên bản kiểm tra PC03"],
  ["VIOLATION_RESOLVED", "Nghiệm thu khắc phục vi phạm"],
  ["MANUAL_OVERRIDE", "Ghi đè điểm rủi ro thủ công"],
  ["FACILITY_RECALCULATED", "Hệ thống tự động tính lại điểm"],
  ["EQUIPMENT_STATUS_CHANGED", "Thay đổi trạng thái thiết bị PCCC"],
]);
const errors: Record<FacilitiesErrorCode, string> = {
  BAD_REQUEST:
    "Mã định danh cơ sở không hợp lệ. Vui lòng mở lại cơ sở từ danh sách.",
  UNAUTHORIZED:
    "Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.",
  FORBIDDEN:
    "Bạn không có quyền xem lịch sử biến động điểm rủi ro của cơ sở này.",
  NOT_FOUND:
    "Không tìm thấy cơ sở hoặc cơ sở đã bị xóa. Chưa thể tải lịch sử biến động điểm rủi ro.",
  RATE_LIMITED: "Có quá nhiều yêu cầu. Vui lòng chờ một lúc rồi thử lại.",
  SERVER_ERROR:
    "Máy chủ chưa thể tải lịch sử biến động điểm rủi ro. Vui lòng thử lại sau.",
  NETWORK_ERROR:
    "Không thể kết nối máy chủ để tải lịch sử. Vui lòng kiểm tra kết nối và thử lại.",
  TIMEOUT: "Yêu cầu tải lịch sử đã hết thời gian chờ. Vui lòng thử lại.",
  MALFORMED_RESPONSE:
    "Dữ liệu lịch sử biến động điểm rủi ro không hợp lệ. Vui lòng thử lại hoặc liên hệ quản trị viên.",
  API_ERROR: "Chưa thể tải lịch sử biến động điểm rủi ro. Vui lòng thử lại.",
  UNKNOWN: "Chưa thể tải lịch sử biến động điểm rủi ro. Vui lòng thử lại.",
  CANCELED: "",
};
const timeFormat = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Ho_Chi_Minh",
});
const dateFormat = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "Asia/Ho_Chi_Minh",
});
const clockFormat = new Intl.DateTimeFormat("vi-VN", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Ho_Chi_Minh",
});
function Time({
  value,
  stacked = false,
}: {
  value: string;
  stacked?: boolean;
}) {
  const time = new Date(value);
  return (
    <time
      dateTime={value}
      className={stacked ? "facilities-risk-history-timestamp" : undefined}
    >
      {stacked ? (
        <>
          <span>{dateFormat.format(time)}</span>{" "}
          <span>{clockFormat.format(time)}</span>
        </>
      ) : (
        timeFormat.format(time)
      )}
    </time>
  );
}
// Prisma stores these documented inspection outcomes as strings; unknown values stay visible.
const inspectionResultLabels = new Map<string, string>([
  ["PASSED", "Đạt"],
  ["CONDITIONAL", "Đạt có điều kiện"],
  ["FAILED", "Không đạt"],
]);
function Delta({ before, after }: { before: number; after: number }) {
  const difference = after - before;
  const direction =
    difference > 0 ? "increase" : difference < 0 ? "decrease" : "unchanged";
  const label =
    difference > 0
      ? "+" + difference + " điểm"
      : difference < 0
        ? "−" + Math.abs(difference) + " điểm"
        : "0 điểm";
  const description =
    difference > 0
      ? "Tăng " + difference + " điểm"
      : difference < 0
        ? "Giảm " + Math.abs(difference) + " điểm"
        : "Không thay đổi điểm";
  return (
    <span
      className={
        "facilities-risk-history-delta facilities-risk-history-" + direction
      }
    >
      <span aria-hidden="true">{label}</span>
      <span className="facilities-sr-only">{description}</span>
    </span>
  );
}
type CopyFeedback = {
  text: string;
  kind: "idle" | "pending" | "success" | "error";
};
function CopyReference({ value }: { value: string }) {
  const [feedback, setFeedback] = useState<CopyFeedback>({
    text: "",
    kind: "idle",
  });
  const [manualCopy, setManualCopy] = useState(false);
  const feedbackId = useId();
  const tailStart = Math.max(0, value.length - 8);
  const attempt = useRef(0);
  const pending = useRef(false);
  const copying = feedback.kind === "pending";
  useEffect(() => {
    pending.current = false;
    setManualCopy(false);
    setFeedback((previous) =>
      previous.kind === "idle" ? previous : { text: "", kind: "idle" },
    );
    return () => {
      attempt.current += 1;
    };
  }, [value]);
  async function copy() {
    if (pending.current) return;
    pending.current = true;
    const current = ++attempt.current;
    setManualCopy(false);
    setFeedback({ text: "Đang sao chép mã PC03…", kind: "pending" });
    try {
      if (!navigator.clipboard?.writeText)
        throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(value);
      if (current === attempt.current)
        setFeedback({ text: "Đã sao chép mã PC03.", kind: "success" });
    } catch {
      if (current === attempt.current)
        setFeedback({
          text: "Không thể sao chép tự động. Hãy hiện mã đầy đủ để sao chép thủ công.",
          kind: "error",
        });
    } finally {
      if (current === attempt.current) pending.current = false;
    }
  }
  return (
    <div className="facilities-risk-history-reference">
      Mã liên kết PC03:{" "}
      <span className="facilities-risk-history-reference-code">
        <span className="facilities-risk-history-reference-id">
          <span className="facilities-risk-history-reference-tail">
            {value.slice(tailStart)}
            <button
              type="button"
              className="facilities-risk-history-copy"
              onClick={copy}
              aria-disabled={copying}
              aria-label={"Sao chép mã PC03 đầy đủ, mã rút gọn " + value.slice(tailStart)}
              aria-describedby={feedbackId}
              title={feedback.text || "Sao chép mã PC03"}
              data-state={feedback.kind}
            >
              {feedback.kind === "success" ? (
                <Check size={16} aria-hidden="true" />
              ) : feedback.kind === "error" ? (
                <AlertCircle size={16} aria-hidden="true" />
              ) : (
                <Copy size={16} aria-hidden="true" />
              )}
            </button>
          </span>
        </span>
      </span>
      <span
        id={feedbackId}
        className="facilities-sr-only facilities-risk-history-copy-status"
        role="status"
        aria-atomic="true"
      >
        {feedback.text}
      </span>
      {feedback.kind === "error" && (
        <div>
          <button type="button" className="facilities-button" aria-expanded={manualCopy}
            aria-controls={manualCopy ? `${feedbackId}-manual` : undefined}
            onClick={() => setManualCopy((visible) => !visible)}>
            {manualCopy ? "Ẩn mã đầy đủ" : "Hiện mã đầy đủ"}
          </button>
          {manualCopy && (
            <label className="facilities-field">
              Mã PC03 đầy đủ — chọn và sao chép thủ công
              <input id={`${feedbackId}-manual`} readOnly value={value}
                onFocus={(event) => event.currentTarget.select()} />
            </label>
          )}
        </div>
      )}
    </div>
  );
}
function InspectionResult({ result }: { result: string }) {
  const state =
    result === "FAILED"
      ? "failed"
      : result === "PASSED"
        ? "passed"
        : result === "CONDITIONAL"
          ? "conditional"
          : "unknown";
  return (
    <span
      className={
        "facilities-risk-history-result facilities-risk-history-result-" + state
      }
    >
      {inspectionResultLabels.get(result) ?? result}
    </span>
  );
}
function HistoryRow({ entry }: { entry: FacilityRiskHistory }) {
  const role = useAuthStore((state) => state.user?.role);
  const inspectionId = entry.inspectionId && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(entry.inspectionId)
    ? entry.inspectionId : null;
  const canOpenInspection =
    role === "ADMIN" || role === "LEADER" || role === "INSPECTOR";
  const referenceLabel = canOpenInspection || role === "OWNER"
    ? "tham chiếu bên dưới" : "mã biên bản PC03";
  // The validated UUID is safe in this pattern; keep adjacent identifiers and punctuation intact.
  const reason = inspectionId && entry.changeReason
    ? entry.changeReason.replace(
      new RegExp(`(^|[^0-9a-z_-])${inspectionId}(?=$|[^0-9a-z_-])`, "gi"),
      (_match, prefix: string) => prefix + referenceLabel,
    ) : entry.changeReason;
  const isInitialScore = entry.triggerEvent === "FACILITY_CREATED";
  return (
    <tr role="row">
      <td role="cell" className="facilities-risk-history-time">
        <Time value={entry.recordedAt} stacked />
      </td>
      <td role="cell" className="facilities-risk-history-event">
        {eventLabels.get(entry.triggerEvent) ?? entry.triggerEvent}
      </td>
      <td role="cell" className="facilities-risk-history-change">
        <div className="facilities-risk-history-change-content">
          <div className="facilities-risk-history-score-pair">
            {!isInitialScore && (
              <>
                <div className="facilities-risk-history-before">
                  <span className="facilities-risk-history-score-label">Trước</span>
                  <span className="facilities-risk-history-score">
                    {entry.scoreBefore}
                  </span>
                </div>
                <span className="facilities-risk-history-arrow" aria-hidden="true">
                  →
                </span>
              </>
            )}
            <div className="facilities-risk-history-after">
              <span className="facilities-risk-history-score-label">{isInitialScore ? "Điểm khởi tạo" : "Sau"}</span>
              <strong className="facilities-risk-history-score">
                {entry.scoreAfter}
              </strong>
            </div>
          </div>
          {!isInitialScore && <Delta before={entry.scoreBefore} after={entry.scoreAfter} />}
        </div>
      </td>
      <td role="cell" className="facilities-risk-history-reason">
        <span
          className="facilities-risk-history-mobile-label"
          aria-hidden="true"
        >
          Lý do và căn cứ
        </span>
        <p>
          {reason?.trim()
            ? reason
            : "Chưa có lý do được ghi nhận."}
        </p>
        {inspectionId && (canOpenInspection || role === "OWNER") ? (
          canOpenInspection ? (
            <p className="facilities-risk-history-reference">
              Mã liên kết PC03:{" "}
              <Link
                to={`/inspections/detail/${encodeURIComponent(inspectionId)}`}
                style={{ textDecoration: "underline" }}
              >
                Xem biên bản PC03
              </Link>
            </p>
          ) : (
            <CopyReference key={`${role}:${inspectionId}`} value={inspectionId} />
          )
        ) : (
          <p className="facilities-risk-history-reference">
            Không có liên kết biên bản.
          </p>
        )}
        {(entry.inspection?.result.trim() || entry.inspection?.approvedAt) && (
          <div className="facilities-risk-history-inspection-meta">
            {entry.inspection?.result.trim() && (
              <p className="facilities-risk-history-reference">
                Kết quả: <InspectionResult result={entry.inspection.result} />
              </p>
            )}
            {entry.inspection?.approvedAt && (
              <p className="facilities-risk-history-reference">
                Duyệt lúc: <Time value={entry.inspection.approvedAt} />
              </p>
            )}
          </div>
        )}
      </td>
    </tr>
  );
}

export function FacilityRiskHistoryPanel({
  history,
  onRetry,
  onRefresh,
  refreshing = false,
  refreshError,
}: {
  history: FacilityRiskHistoryResource;
  onRetry: () => void;
  onRefresh?: () => void;
  refreshing?: boolean;
  refreshError?: FacilitiesApiError | null;
}) {
  const id = useId();
  const headingId = "risk-history-heading-" + id;
  const hintId = "risk-history-hint-" + id;
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScroll, setCanScroll] = useState(false);
  const hasRows = history.status === "success" && history.data.length > 0;
  useEffect(() => {
    const scroll = scrollRef.current;
    if (!scroll || !hasRows) return;
    function measure() {
      if (!scroll) return;
      const next = scroll.scrollWidth > scroll.clientWidth + 1;
      setCanScroll((previous) => (previous === next ? previous : next));
    }
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(scroll);
    const table = scroll.querySelector("table");
    if (table) observer.observe(table);
    return () => observer.disconnect();
  }, [hasRows]);
  const busy = history.status === "loading" || refreshing;
  const canRetry =
    history.status === "error" &&
    !["BAD_REQUEST", "UNAUTHORIZED", "FORBIDDEN", "NOT_FOUND"].includes(
      history.error.code,
    );
  return (
    <section className="facilities-risk-history" aria-labelledby={headingId}>
      <div className="facilities-risk-history-toolbar">
        <h3 id={headingId}>Lịch sử biến động điểm rủi ro</h3>
        {onRefresh && (
          <button
            type="button"
            className="facilities-button"
            aria-disabled={busy || (history.status === "error" && !canRetry)}
            onClick={() => {
              if (!busy && !(history.status === "error" && !canRetry))
                onRefresh();
            }}
          >
            Làm mới lịch sử
          </button>
        )}
      </div>
      {refreshError && (
        <p className="facilities-detail-note" role="alert">
          Chưa cập nhật được lịch sử. Đang hiển thị dữ liệu gần nhất.{" "}
          {errors[refreshError.code]}
        </p>
      )}
      {/* Keep announcements outside the busy container; do not make the entire table live. */}
      <p className="facilities-sr-only" role="status" aria-atomic="true">
        {busy
          ? "Đang tải lịch sử biến động điểm rủi ro."
          : history.status === "success" && history.data.length
            ? "Đã tải " + history.data.length + " bản ghi lịch sử."
            : history.status === "success"
              ? "Chưa có lịch sử biến động điểm rủi ro."
              : ""}
      </p>
      <div aria-busy={busy}>
        {history.status === "loading" && (
          <div className="facilities-risk-history-skeleton" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
        )}
        {history.status === "error" && (
          <div className="facilities-risk-history-state">
            <p role="alert">{errors[history.error.code]}</p>
            {canRetry && (
              <button
                type="button"
                className="facilities-button"
                aria-label="Thử lại tải lịch sử biến động điểm rủi ro"
                onClick={onRetry}
              >
                Thử lại
              </button>
            )}
          </div>
        )}
        {history.status === "canceled" && (
          <div className="facilities-risk-history-state">
            <button
              type="button"
              className="facilities-button"
              onClick={onRetry}
            >
              Tải lại lịch sử
            </button>
          </div>
        )}
        {history.status === "success" &&
          (history.data.length ? (
            <>
              <p id={hintId} className="facilities-risk-history-hint">
                Theo thứ tự thời gian từ cũ đến mới · Giờ Việt Nam.
                {canScroll && <span> Cuộn ngang để xem đầy đủ.</span>}
              </p>
              <div
                ref={scrollRef}
                className="facilities-table-scroll facilities-risk-history-scroll"
                role="region"
                tabIndex={canScroll ? 0 : -1}
                aria-labelledby={headingId}
                aria-describedby={hintId}
              >
                <table className="facilities-risk-history-table" role="table">
                  <caption className="facilities-sr-only">
                    Các lần biến động điểm rủi ro, lý do và mã liên kết biên bản
                    PC03
                  </caption>
                  <thead role="rowgroup">
                    <tr role="row">
                      {[
                        "Thời điểm",
                        "Sự kiện",
                        "Thay đổi điểm",
                        "Lý do và căn cứ",
                      ].map((label) => (
                        <th key={label} scope="col" role="columnheader">
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody role="rowgroup">
                    {history.data.map((entry) => (
                      <HistoryRow key={entry.id} entry={entry} />
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p className="facilities-risk-history-empty">
              Chưa có lịch sử biến động điểm rủi ro.
            </p>
          ))}
      </div>
    </section>
  );
}
