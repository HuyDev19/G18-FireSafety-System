import {
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { AlertCircle, ArrowLeft, Loader2 } from "lucide-react";
import type { FacilityDetail } from "./facilities.types";
import { useFacilityDetail } from "./useFacilityDetail";
import { useFacilityRiskHistory } from "./useFacilityRiskHistory";
import { FacilityRiskHistoryPanel } from "./FacilityRiskHistoryPanel";
import { EquipmentManagementPage } from "../equipments/EquipmentManagementPage";
import type { EquipmentMutationSuccess } from "../equipments/equipments.types";
import { FacilityViolationsPanel } from "./FacilityViolationsPanel";
import { FacilityDocumentsPanel } from "./FacilityDocumentsPanel";
import { FacilityInspectionsPanel } from "./FacilityInspectionsPanel";
import { FacilityIncidentsPanel } from "./FacilityIncidentsPanel";
import { FacilityLocationPanel } from "./FacilityLocationPanel";
import "./facilities.css";
import "./facility-equipment-sync.css";
import "./facility-sync.css";

const tabs = [
  { id: "general", label: "Thông tin chung" },
  { id: "equipment", label: "Thiết bị" },
  { id: "inspection", label: "Kiểm tra" },
  { id: "violation", label: "Vi phạm" },
  { id: "incident", label: "Sự cố" },
  { id: "document", label: "Hồ sơ" },
  { id: "map", label: "Bản đồ" },
] as const;
const riskLabels = { LOW: "Thấp", MEDIUM: "Trung bình", HIGH: "Cao" } as const;
const statusLabels = {
  ACTIVE: "Hoạt động",
  SUSPENDED: "Tạm đình chỉ",
  CLOSED: "Ngừng hoạt động",
} as const;
const numberFormat = new Intl.NumberFormat("vi-VN", {
  maximumFractionDigits: 6,
});
const dayFormat = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "Asia/Ho_Chi_Minh",
});
const timeFormat = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Ho_Chi_Minh",
});
const missing = "Chưa cập nhật";

function text(value?: string | null) {
  return value?.trim() || missing;
}
function number(value?: number | null) {
  return value != null && Number.isFinite(value)
    ? numberFormat.format(value)
    : missing;
}
function date(value: string | null, withTime = false) {
  if (!value || !Number.isFinite(Date.parse(value))) return missing;
  return (
    <time dateTime={value}>
      {(withTime ? timeFormat : dayFormat).format(new Date(value))}
    </time>
  );
}
function RiskBadge({
  level,
  descriptive = false,
}: {
  level: FacilityDetail["riskLevel"];
  descriptive?: boolean;
}) {
  return (
    <span className={"facilities-badge facilities-risk-" + level.toLowerCase()}>
      <span aria-hidden="true" />
      {descriptive
        ? "Rủi ro " + riskLabels[level].toLocaleLowerCase("vi-VN")
        : riskLabels[level]}
    </span>
  );
}
function StatusBadge({ status }: { status: FacilityDetail["status"] }) {
  return (
    <span
      className={"facilities-badge facilities-status-" + status.toLowerCase()}
    >
      {status === "ACTIVE" && (
        <span className="facilities-status-dot" aria-hidden="true" />
      )}
      {statusLabels[status]}
    </span>
  );
}
function InfoGroup({
  title,
  fields,
  children,
}: {
  title: string;
  fields: [string, ReactNode][];
  children?: ReactNode;
}) {
  const id = useId();
  return (
    <section className="facilities-detail-group" aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      <dl className="facilities-detail-fields">
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd
              className={
                value === missing ? "facilities-detail-missing" : undefined
              }
            >
              {value}
            </dd>
          </div>
        ))}
      </dl>
      {children}
    </section>
  );
}

/** Accept only the list route and its known filters; never an arbitrary navigation target. */
function listReturnPath(state: unknown) {
  if (
    typeof state !== "object" ||
    state === null ||
    !("from" in state) ||
    typeof state.from !== "string"
  )
    return "/facilities";
  const from = state.from;
  if (from !== "/facilities" && !from.startsWith("/facilities?"))
    return "/facilities";
  const source = new URLSearchParams(from.split("?").slice(1).join("?"));
  const query = new URLSearchParams();
  for (const key of [
    "search",
    "district",
    "facilityTypeId",
    "riskLevel",
    "page",
    "limit",
  ]) {
    const value = source.get(key);
    if (value) query.set(key, value);
  }
  return "/facilities" + (query.size ? "?" + query.toString() : "");
}

function GeneralInformation({ facility: f }: { facility: FacilityDetail }) {
  return (
    <div className="facilities-detail-columns">
      <div className="facilities-detail-column">
        <InfoGroup
          title="Thông tin định danh"
          fields={[
            ["Mã cơ sở", text(f.code)],
            ["Tên cơ sở", text(f.name)],
            ["Loại hình", text(f.facilityTypeName)],
            ["Trạng thái", <StatusBadge status={f.status} />],
          ]}
        />
        <InfoGroup
          title="Địa chỉ và địa bàn"
          fields={[
            ["Địa chỉ", text(f.address)],
            ["Phường/xã", text(f.ward)],
            ["Quận/huyện", text(f.district)],
            ["Tỉnh/thành phố", text(f.province)],
          ]}
        />
        <InfoGroup
          title="Quy mô cơ sở"
          fields={[
            ["Diện tích", number(f.areaM2) + " m²"],
            ["Số tầng", number(f.floors)],
            [
              "Năm xây dựng",
              f.builtYear == null ? missing : String(f.builtYear),
            ],
          ]}
        />
        <InfoGroup
          title="Chủ cơ sở"
          fields={[
            ["Tên liên hệ", text(f.ownerName)],
            ["Điện thoại", text(f.ownerPhone)],
            ["Email", text(f.ownerEmail)],
            [
              "Tài khoản chủ cơ sở",
              f.ownerUser
                ? f.ownerUser.isActive
                  ? "Đã liên kết · Hoạt động"
                  : "Đã liên kết · Đã khóa"
                : "Chưa liên kết",
            ],
          ]}
        >
          <p className="facilities-detail-note">
            Thông tin liên hệ của cơ sở được trình bày riêng với trạng thái tài
            khoản đăng nhập của chủ cơ sở.
          </p>
        </InfoGroup>
        <InfoGroup
          title="Cán bộ phụ trách"
          fields={
            f.assignedInspector
              ? [
                  ["Họ tên", text(f.assignedInspector.fullName)],
                  ["Điện thoại", text(f.assignedInspector.phone)],
                  ["Email", text(f.assignedInspector.email)],
                ]
              : [["Phân công", "Chưa phân công"]]
          }
        />
      </div>
      <div className="facilities-detail-column">
        <InfoGroup
          title="Đánh giá rủi ro"
          fields={[
            [
              "Điểm rủi ro hiện tại",
              <div className="facilities-detail-current-risk">
                <span className="facilities-detail-score">
                  <strong>{number(f.riskScore)}</strong>
                  <span> / 100</span>
                </span>
                <span className="facilities-detail-risk-label">
                  <span className="facilities-sr-only">Mức độ rủi ro: </span>
                  <RiskBadge level={f.riskLevel} descriptive />
                </span>
              </div>,
            ],
            [
              "Ghi đè thủ công",
              f.riskOverridden ? (
                <strong className="facilities-detail-override">
                  Có ghi đè thủ công
                </strong>
              ) : (
                "Không ghi đè thủ công"
              ),
            ],
          ]}
        >
          <div className="facilities-detail-history">
            <h4>Đánh giá gần nhất</h4>
            {f.riskAssessments?.length ? (
              <ol>
                {f.riskAssessments.map((assessment) => (
                  <li key={assessment.id}>
                    <div className="facilities-detail-history-heading">
                      <strong>{number(assessment.score)} / 100</strong>
                      <RiskBadge level={assessment.riskLevel} />
                    </div>
                    <p>
                      {date(assessment.assessedAt, true)} ·{" "}
                      {assessment.isManual
                        ? "Đánh giá thủ công"
                        : "Đánh giá tự động"}
                    </p>
                    {assessment.reason?.trim() && (
                      <p>Lý do: {assessment.reason}</p>
                    )}
                  </li>
                ))}
              </ol>
            ) : (
              <p>Chưa có lịch sử đánh giá rủi ro.</p>
            )}
          </div>
        </InfoGroup>
        <InfoGroup
          title="Thông tin kiểm tra"
          fields={[
            ["Kiểm tra gần nhất", date(f.lastInspectedAt)],
            ["Hạn kiểm tra tiếp theo", date(f.nextInspectionDue)],
            ["Số lịch kiểm tra", number(f.counts.schedules)],
            ["Vi phạm chưa giải quyết", number(f.counts.violations)],
          ]}
        >
          <p className="facilities-detail-note">
            Số lịch kiểm tra bao gồm các trạng thái lịch, không đại diện cho số
            cuộc kiểm tra đã hoàn tất.
          </p>
        </InfoGroup>
        <InfoGroup
          title="Thông tin hồ sơ"
          fields={[
            ["Thiết bị", number(f.counts.equipments)],
            ["Sự cố", number(f.counts.incidents)],
            ["Tài liệu", number(f.counts.documents)],
            ["Ngày tạo", date(f.createdAt, true)],
            ["Cập nhật gần nhất", date(f.updatedAt, true)],
            ["Vĩ độ", number(f.latitude)],
            ["Kinh độ", number(f.longitude)],
          ]}
        >
          <p className="facilities-detail-note">
            Thời gian hồ sơ và đánh giá hiển thị theo giờ Việt Nam.
          </p>
        </InfoGroup>
      </div>
    </div>
  );
}

function DetailContent({
  facility,
  navigationKey,
  onEquipmentMutationSuccess,
  onRefresh,
  refreshing,
}: {
  facility: FacilityDetail;
  navigationKey: string;
  onRefresh: () => void;
  refreshing: boolean;
  onEquipmentMutationSuccess: (result: EquipmentMutationSuccess) => void;
}) {
  const {
    history,
    retry,
    refresh,
    refreshing: historyRefreshing,
    refreshError: historyRefreshError,
  } = useFacilityRiskHistory(facility.id, navigationKey);
  const [active, setActive] = useState(0);
  const [refreshVersion, setRefreshVersion] = useState(0);
  function synchronize() {
    if (refreshing || historyRefreshing) return;
    onRefresh();
    if (active === 0) refresh();
    setRefreshVersion((value) => value + 1);
  }
  function selectTab(next: number) {
    if (next === active) return;
    if (next === 0) {
      onRefresh();
      refresh();
    } else if (next === 3) onRefresh();
    setActive(next);
  }
  const instanceId = useId();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const tabId = (index: number) =>
    "facility-tab-" + instanceId + "-" + tabs[index].id;
  const panelId = (index: number) =>
    "facility-panel-" + instanceId + "-" + tabs[index].id;
  function handleTabKey(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    let next: number;
    if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft")
      next = (index + tabs.length - 1) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault();
    selectTab(next);
    tabRefs.current[next]?.focus({ preventScroll: true });
    tabRefs.current[next]?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
      behavior: "instant",
    });
  }
  return (
    <>
      <header className="facilities-detail-heading">
        <div className="facilities-detail-toolbar">
          <h1 id="facility-detail-title">{text(facility.name)}</h1>
          <button
            type="button"
            className="facilities-button"
            aria-disabled={refreshing || historyRefreshing}
            onClick={synchronize}
          >
            Làm mới thông tin cơ sở
          </button>
        </div>
        <div className="facilities-detail-meta">
          <span>
            Mã cơ sở: <strong>{text(facility.code)}</strong>
          </span>
          <span className="facilities-detail-statuses">
            <span className="facilities-detail-risk-label">
              <span className="facilities-sr-only">Mức độ rủi ro: </span>
              <RiskBadge level={facility.riskLevel} descriptive />
            </span>
            <StatusBadge status={facility.status} />
          </span>
          <span>Loại hình: {text(facility.facilityTypeName)}</span>
        </div>
        <p>{text(facility.address)}</p>
      </header>
      <div className="facilities-panel facilities-detail-panel">
        <div
          className="facilities-detail-tabs"
          role="tablist"
          aria-label="Thông tin cơ sở"
        >
          {tabs.map((tab, index) => (
            <button
              key={tab.id}
              ref={(element) => {
                tabRefs.current[index] = element;
              }}
              id={tabId(index)}
              type="button"
              role="tab"
              aria-selected={active === index}
              aria-controls={panelId(index)}
              tabIndex={active === index ? 0 : -1}
              onClick={() => selectTab(index)}
              onKeyDown={(event) => handleTabKey(event, index)}
            >
              {tab.label}
            </button>
          ))}
        </div>
        {tabs.map((tab, index) => (
          <div
            key={tab.id}
            id={panelId(index)}
            role="tabpanel"
            aria-labelledby={tabId(index)}
            hidden={active !== index}
            tabIndex={0}
            className="facilities-detail-tab-content"
          >
            {tab.id === "document" ? (
              <FacilityDocumentsPanel
                facilityId={facility.id}
                active={active === index}
                navigationKey={navigationKey}
              />
            ) : (
              active === index &&
              (index === 0 ? (
                <>
                  <h2 className="facilities-sr-only">Thông tin chung</h2>
                  <GeneralInformation facility={facility} />
                  <FacilityRiskHistoryPanel
                    history={history}
                    onRetry={retry}
                    onRefresh={() => {
                      refresh();
                      onRefresh();
                    }}
                    refreshing={historyRefreshing}
                    refreshError={historyRefreshError}
                  />
                </>
              ) : tab.id === "equipment" ? (
                <EquipmentManagementPage
                  facilityScope={{
                    id: facility.id,
                    code: facility.code,
                    name: facility.name,
                  }}
                  onMutationSuccess={(result) => {
                    if (result.facilityId !== facility.id) return;
                    refresh();
                    onEquipmentMutationSuccess(result);
                  }}
                />
              ) : tab.id === "inspection" ? (
                <FacilityInspectionsPanel facilityId={facility.id} active navigationKey={navigationKey} />
              ) : tab.id === "violation" ? (
                <FacilityViolationsPanel
                  facility={facility}
                  navigationKey={navigationKey}
                  refreshVersion={refreshVersion}
                  onRefreshFacility={onRefresh}
                />
              ) : tab.id === "incident" ? (
                <FacilityIncidentsPanel facilityId={facility.id} />
              ) : tab.id === "map" ? (
                <FacilityLocationPanel facility={facility} />
              ) : null)
            )}
            {active === index &&
              tab.id === "equipment" &&
              history.status === "loading" && (
                <p className="facilities-detail-note" role="status">
                  Đang đồng bộ lịch sử biến động điểm rủi ro…
                </p>
              )}
            {active === index &&
              tab.id === "equipment" &&
              history.status === "error" && (
                <div className="facilities-detail-sync-error" role="alert">
                  <p>
                    Chưa thể đồng bộ lịch sử biến động điểm rủi ro:{" "}
                    {history.error.message}
                  </p>
                  <button
                    type="button"
                    className="facilities-button"
                    onClick={refresh}
                  >
                    Thử lại lịch sử
                  </button>
                </div>
              )}
          </div>
        ))}
      </div>
    </>
  );
}

export function FacilityDetailPage() {
  const { id = "" } = useParams<{ id: string }>();
  const location = useLocation();
  const { detail, retry, refresh, refreshing, refreshError } =
    useFacilityDetail(id, location.key);
  const error = detail.error;
  const canRetry =
    error &&
    !["BAD_REQUEST", "UNAUTHORIZED", "FORBIDDEN", "NOT_FOUND"].includes(
      error.code,
    );
  function handleEquipmentMutation(result: EquipmentMutationSuccess) {
    if (detail.status === "success" && result.facilityId === detail.data?.id)
      refresh();
  }
  const title =
    error?.code === "NOT_FOUND"
      ? "Không tìm thấy cơ sở"
      : error?.code === "FORBIDDEN"
        ? "Không có quyền xem cơ sở"
        : error?.code === "UNAUTHORIZED"
          ? "Phiên đăng nhập đã hết hạn"
          : error?.code === "BAD_REQUEST"
            ? "Mã định danh cơ sở không hợp lệ"
            : "Chưa thể tải hồ sơ cơ sở";
  return (
    <section
      className="facilities-page facilities-detail-page"
      aria-labelledby="facility-detail-title"
    >
      <Link
        className="facilities-detail-back"
        to={listReturnPath(location.state)}
      >
        <ArrowLeft size={17} aria-hidden="true" />
        Quay lại danh sách cơ sở
      </Link>
      {detail.status === "success" && detail.data ? (
        <>
          {refreshing && (
            <p className="facilities-sr-only" role="status">
              Đang cập nhật hồ sơ cơ sở…
            </p>
          )}
          {refreshError && (
            <div className="facilities-detail-sync-error" role="alert">
              <p>
                Chưa cập nhật được hồ sơ cơ sở. Đang hiển thị dữ liệu gần nhất:{" "}
                {refreshError.message}
              </p>
              <button
                type="button"
                className="facilities-button"
                onClick={refresh}
              >
                Thử lại đồng bộ
              </button>
            </div>
          )}
          <DetailContent
            key={id + ":" + location.key}
            facility={detail.data}
            navigationKey={location.key}
            onEquipmentMutationSuccess={handleEquipmentMutation}
            onRefresh={refresh}
            refreshing={refreshing}
          />
        </>
      ) : (
        <>
          <header className="facilities-page-heading">
            <h1 id="facility-detail-title">Chi tiết cơ sở PCCC</h1>
          </header>
          <div
            className="facilities-panel"
            aria-busy={detail.status === "loading"}
          >
            {detail.status === "loading" ? (
              <div className="facilities-state" role="status">
                <Loader2
                  size={26}
                  aria-hidden="true"
                  className="facilities-loading-icon"
                />
                <h2>Đang tải hồ sơ cơ sở…</h2>
                <p>Vui lòng chờ trong giây lát.</p>
              </div>
            ) : error ? (
              <div className="facilities-state facilities-error" role="alert">
                <AlertCircle size={28} aria-hidden="true" />
                <h2>{title}</h2>
                <p>
                  {error.code === "BAD_REQUEST"
                    ? "Vui lòng mở cơ sở từ danh sách hoặc kiểm tra lại đường dẫn."
                    : error.message}
                </p>
                {canRetry && (
                  <button
                    type="button"
                    className="facilities-button"
                    onClick={retry}
                  >
                    Thử lại
                  </button>
                )}
              </div>
            ) : (
              <div className="facilities-state" role="status">
                <h2>Yêu cầu đã được hủy</h2>
                <p>Bạn có thể tải lại hồ sơ khi sẵn sàng.</p>
                <button
                  type="button"
                  className="facilities-button"
                  onClick={retry}
                >
                  Tải lại hồ sơ
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
