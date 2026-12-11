import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Wrench,
} from "lucide-react";
import { useAuthStore } from "../../stores/useAuthStore";
import { EquipmentComplianceTable } from "./EquipmentComplianceTable";
import { EquipmentFacilityFilter } from "./EquipmentFacilityFilter";
import { EquipmentMutationDialog } from "./EquipmentMutationDialog";
import { Role2Select } from "./Role2Select";
import type { Role2SelectOption } from "./role2Select.helpers";
import type {
  Equipment,
  EquipmentCondition,
  EquipmentExpiryStatus,
  EquipmentMutationSuccess,
  EquipmentQuery,
} from "./equipments.types";
import { useEquipments } from "./useEquipments";
import "./equipments.css";

const pageSize = 10;
const conditionLabels: Record<EquipmentCondition, string> = {
  GOOD: "Tốt",
  NEEDS_REPAIR: "Cần sửa chữa",
  NEEDS_MAINTENANCE: "Cần bảo trì",
  BROKEN: "Hư hỏng",
  EXPIRED: "Đã hết hạn",
};
const conditionSelectOptions: Role2SelectOption[] = [
  { value: "", label: "Tất cả tình trạng" },
  ...Object.entries(conditionLabels).map(([value, label]) => ({
    value,
    label,
  })),
];
const expiryLabels: Record<EquipmentExpiryStatus, string> = {
  VALID: "Còn hạn",
  EXPIRING_SOON: "Sắp hết hạn",
  EXPIRED: "Đã hết hạn",
};
const dateFormat = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const numberFormat = new Intl.NumberFormat("vi-VN");
const normalize = (value: string) => value.trim().normalize("NFC");

function formatDate(value: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return "Chưa cập nhật";
  return dateFormat.format(new Date(value));
}

type EquipmentDialogState =
  | { mode: "create" }
  | { mode: "edit" | "delete"; equipment: Equipment };

interface EquipmentFacilityScope {
  id: string;
  code: string;
  name: string;
}

interface EquipmentManagementPageProps {
  onMutationSuccess?: (result: EquipmentMutationSuccess) => void;
  facilityScope?: EquipmentFacilityScope;
}

export function EquipmentManagementPage({
  onMutationSuccess,
  facilityScope,
}: EquipmentManagementPageProps = {}) {
  const user = useAuthStore((state) => state.user);
  const mutationFocusRef = useRef<HTMLDivElement>(null);
  const canMutate = user?.role === "ADMIN" || user?.role === "INSPECTOR";
  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const [selectedFacility, setSelectedFacility] =
    useState<EquipmentFacilityScope | null>(null);
  const facility = facilityScope ?? selectedFacility;
  const [condition, setCondition] = useState<EquipmentCondition | "">("");
  const [expiringSoon, setExpiringSoon] = useState(false);
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState<EquipmentDialogState | null>(null);
  const [complianceRefreshSignal, setComplianceRefreshSignal] = useState(0);
  const [mutationNotice, setMutationNotice] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = normalize(searchDraft);
      setSearch((current) => (current === next ? current : next));
      if (normalize(searchDraft) !== search) setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchDraft, search]);

  const searchPending = normalize(searchDraft) !== search;
  const query = useMemo<EquipmentQuery>(
    () => ({
      page,
      limit: pageSize,
      ...(search ? { search } : {}),
      ...(!facilityScope && selectedFacility
        ? { facilityId: selectedFacility.id }
        : {}),
      ...(condition ? { condition } : {}),
      ...(expiringSoon
        ? { expiringWithinDays: 30, includeExpired: false }
        : {}),
    }),
    [page, search, facilityScope, selectedFacility, condition, expiringSoon],
  );
  const list = useEquipments(query, {
    enabled: !searchPending,
    ...(facilityScope ? { facilityId: facilityScope.id } : {}),
  });
  const result = list.data;
  const correctingPage =
    !!result &&
    (result.meta.totalPages === 0 ? page !== 1 : page > result.meta.totalPages);

  useEffect(() => {
    if (!correctingPage || !result) return;
    setPage(result.meta.totalPages === 0 ? 1 : result.meta.totalPages);
  }, [correctingPage, result]);

  const data = searchPending || correctingPage ? null : result;
  const error = list.error;
  const canRetry =
    error && !["UNAUTHORIZED", "FORBIDDEN", "BAD_REQUEST"].includes(error.code);
  const hasFilters = !!(
    searchDraft ||
    (!facilityScope && facility) ||
    condition ||
    expiringSoon
  );
  const rowStart =
    data && data.data.length ? (data.meta.page - 1) * data.meta.limit + 1 : 0;
  const rowEnd = data && data.data.length ? rowStart + data.data.length - 1 : 0;
  const isLoading =
    searchPending || correctingPage || list.status === "loading";

  function resetFilters() {
    setSearchDraft("");
    setSearch("");
    if (!facilityScope) setSelectedFacility(null);
    setCondition("");
    setExpiringSoon(false);
    setPage(1);
  }

  function reloadEquipmentData() {
    list.retry();
    setComplianceRefreshSignal((value) => value + 1);
  }

  function handleMutationSuccess(result: EquipmentMutationSuccess) {
    reloadEquipmentData();
    window.requestAnimationFrame(() => mutationFocusRef.current?.focus());
    const action =
      result.action === "created"
        ? "đã được thêm"
        : result.action === "updated"
          ? "đã được cập nhật"
          : "đã được xóa";
    setMutationNotice(
      `Thiết bị ${action}. Danh sách và đối chiếu đang được làm mới.`,
    );
    onMutationSuccess?.(result);
  }

  return (
    <section
      className={`equipments-page${facilityScope ? " equipments-page--embedded" : ""}`}
      aria-labelledby="equipments-title"
    >
      <header className="equipments-heading">
        <div className="equipments-heading-row">
          <div>
            {facilityScope ? (
              <h2 id="equipments-title">Thiết bị PCCC</h2>
            ) : (
              <h1 id="equipments-title">Quản lý thiết bị PCCC</h1>
            )}
            <p>
              {facilityScope
                ? "Danh sách thiết bị, định mức bắt buộc và tình trạng tại cơ sở."
                : "Theo dõi tình trạng, cơ sở quản lý và thời hạn thiết bị."}
            </p>
          </div>
          {canMutate && (
            <button
              type="button"
              className="equipments-button equipment-add-button"
              onClick={() => setDialog({ mode: "create" })}
            >
              <Plus size={18} aria-hidden="true" />
              Thêm thiết bị
            </button>
          )}
        </div>
      </header>
      {mutationNotice && (
        <p
          className="equipment-mutation-notice"
          role="status"
          aria-live="polite"
        >
          {mutationNotice}
        </p>
      )}

      <div className="equipments-panel">
        <form
          className="equipments-filters"
          aria-label="Tìm kiếm và lọc thiết bị"
          onSubmit={(event) => event.preventDefault()}
        >
          <div className="equipments-field equipments-search-field">
            <label htmlFor="equipments-search">Tìm kiếm thiết bị</label>
            <div className="equipments-search-control">
              <Search size={18} strokeWidth={1.75} aria-hidden="true" />
              <input
                id="equipments-search"
                type="search"
                autoComplete="off"
                placeholder="Tên, mã danh mục, model hoặc số sê-ri"
                value={searchDraft}
                onChange={(event) => setSearchDraft(event.target.value)}
              />
            </div>
          </div>
          {!facilityScope && (
            <EquipmentFacilityFilter
              value={selectedFacility}
              onChange={(value) => {
                setSelectedFacility(value);
                setPage(1);
              }}
            />
          )}
          <div className="equipments-field">
            <label htmlFor="equipments-condition">Tình trạng thiết bị</label>
            <Role2Select
              id="equipments-condition"
              label="Tình trạng thiết bị"
              value={condition}
              options={conditionSelectOptions}
              onChange={(value) => {
                setCondition(value as EquipmentCondition | "");
                setPage(1);
              }}
            />
          </div>
          <label className="equipments-expiring-filter">
            <input
              type="checkbox"
              checked={expiringSoon}
              onChange={(event) => {
                setExpiringSoon(event.target.checked);
                setPage(1);
              }}
            />
            <span>Sắp hết hạn trong 30 ngày</span>
          </label>
          <button
            type="button"
            className="equipments-button equipments-reset"
            disabled={!hasFilters}
            onClick={resetFilters}
          >
            <RotateCcw size={16} aria-hidden="true" />
            Xóa bộ lọc
          </button>
        </form>
        <div
          ref={mutationFocusRef}
          className="equipments-results"
          aria-busy={isLoading}
          tabIndex={-1}
        >
          {isLoading ? (
            <div className="equipments-state" role="status">
              <Loader2
                className="equipments-loading-icon"
                size={26}
                aria-hidden="true"
              />
              <h2>
                {searchPending
                  ? "Đang cập nhật tìm kiếm…"
                  : "Đang tải danh sách thiết bị…"}
              </h2>
              <p>Vui lòng chờ trong giây lát.</p>
            </div>
          ) : error ? (
            <div className="equipments-state equipments-error" role="alert">
              <AlertCircle size={28} aria-hidden="true" />
              <h2>
                {error.code === "FORBIDDEN"
                  ? "Không có quyền xem danh sách thiết bị"
                  : error.code === "UNAUTHORIZED"
                    ? "Phiên đăng nhập đã hết hạn"
                    : "Chưa thể hiển thị danh sách"}
              </h2>
              <p>{error.message}</p>
              {canRetry && (
                <button
                  type="button"
                  className="equipments-button"
                  onClick={list.retry}
                >
                  Thử lại
                </button>
              )}
            </div>
          ) : list.status === "canceled" ? (
            <div className="equipments-state" role="status">
              <h2>Yêu cầu đã được hủy</h2>
              <button
                type="button"
                className="equipments-button"
                onClick={list.retry}
              >
                Tải lại danh sách
              </button>
            </div>
          ) : data && data.data.length === 0 ? (
            <div className="equipments-state">
              <Wrench size={30} aria-hidden="true" />
              <h2>
                {hasFilters
                  ? "Không tìm thấy thiết bị phù hợp"
                  : "Chưa có thiết bị trong phạm vi quản lý"}
              </h2>
              <p>
                {hasFilters
                  ? "Hãy điều chỉnh từ khóa hoặc bộ lọc để tìm lại."
                  : "Danh sách sẽ hiển thị khi có thiết bị trong phạm vi được cấp quyền."}
              </p>
              {hasFilters && (
                <button
                  type="button"
                  className="equipments-button"
                  onClick={resetFilters}
                >
                  Xóa bộ lọc
                </button>
              )}
            </div>
          ) : data ? (
            <div
              className="equipments-table-scroll"
              role="region"
              aria-label="Bảng thiết bị PCCC, có thể cuộn ngang"
              tabIndex={0}
            >
              <table
                className={`equipments-table equipments-management-table ${facilityScope ? "is-embedded" : "is-global"} ${canMutate ? "has-actions" : "read-only"}`}
              >
                <caption className="equipments-sr-only">
                  {facilityScope
                    ? "Danh sách thiết bị phòng cháy chữa cháy tại cơ sở đang xem"
                    : "Danh sách thiết bị phòng cháy chữa cháy trong phạm vi được cấp quyền"}
                </caption>
                <colgroup>
                  <col className="equipments-col-primary" />
                  {!facilityScope && (
                    <col className="equipments-col-facility" />
                  )}
                  <col className="equipments-col-number" />
                  <col className="equipments-col-condition" />
                  <col className="equipments-col-expiry" />
                  <col className="equipments-col-date" />
                  <col className="equipments-col-location" />
                  {canMutate && <col className="equipments-col-actions" />}
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col">Thiết bị</th>
                    {!facilityScope && <th scope="col">Cơ sở</th>}
                    <th className="equipments-table-number" scope="col">
                      Số lượng
                    </th>
                    <th className="equipments-table-center" scope="col">
                      Tình trạng thiết bị
                    </th>
                    <th className="equipments-table-center" scope="col">
                      Tình trạng hạn dùng
                    </th>
                    <th className="equipments-table-center" scope="col">
                      Ngày hết hạn
                    </th>
                    <th scope="col">Vị trí</th>
                    {canMutate && (
                      <th className="equipments-table-center" scope="col">
                        Thao tác
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {data.data.map((equipment) => (
                    <tr key={equipment.id}>
                      <th scope="row" className="equipments-identity">
                        <strong>{equipment.name}</strong>
                        <span>
                          {equipment.categoryCode}
                          {equipment.brandModel
                            ? ` · ${equipment.brandModel}`
                            : ""}
                        </span>
                        {equipment.serialNo && (
                          <small>Sê-ri: {equipment.serialNo}</small>
                        )}
                      </th>
                      {!facilityScope && (
                        <td className="equipments-facility-cell">
                          <strong>
                            {equipment.facility?.name ??
                              facility?.name ??
                              "Cơ sở trong phạm vi được cấp quyền"}
                          </strong>
                          {(equipment.facility?.code ?? facility?.code) && (
                            <span>
                              {equipment.facility?.code ?? facility?.code}
                            </span>
                          )}
                        </td>
                      )}
                      <td className="equipments-table-number">
                        {numberFormat.format(equipment.quantity)}
                      </td>
                      <td className="equipments-table-center">
                        <span
                          className={`equipments-badge equipments-condition-${equipment.condition.toLowerCase().replace(/_/g, "-")}`}
                        >
                          {conditionLabels[equipment.condition]}
                        </span>
                      </td>
                      <td className="equipments-table-center">
                        <span
                          className={`equipments-badge equipments-expiry-${equipment.expiryStatus.toLowerCase().replace(/_/g, "-")}`}
                        >
                          {expiryLabels[equipment.expiryStatus]}
                        </span>
                      </td>
                      <td className="equipments-table-center">
                        <time dateTime={equipment.expiresAt}>
                          {formatDate(equipment.expiresAt)}
                        </time>
                      </td>
                      <td>
                        {equipment.locationNote.trim() || "Chưa cập nhật"}
                      </td>
                      {canMutate && (
                        <td className="equipments-table-center">
                          <div className="equipments-row-actions">
                            <button
                              type="button"
                              className="equipment-row-action"
                              title={`Sửa ${equipment.name}`}
                              aria-label={`Sửa ${equipment.name}`}
                              onClick={() =>
                                setDialog({ mode: "edit", equipment })
                              }
                            >
                              <Pencil size={17} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className="equipment-row-action equipment-row-delete"
                              title={`Xóa ${equipment.name}`}
                              aria-label={`Xóa ${equipment.name}`}
                              onClick={() =>
                                setDialog({ mode: "delete", equipment })
                              }
                            >
                              <Trash2 size={17} aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>

        <footer className="equipments-pagination">
          {data && (
            <p aria-live="polite">
              Hiển thị {numberFormat.format(rowStart)}–
              {numberFormat.format(rowEnd)} trên{" "}
              {numberFormat.format(data.meta.total)} kết quả
            </p>
          )}
          <nav aria-label="Phân trang thiết bị">
            <button
              type="button"
              className="equipments-button"
              disabled={
                !data || data.meta.totalPages === 0 || data.meta.page <= 1
              }
              onClick={() => setPage((value) => Math.max(1, value - 1))}
            >
              <ChevronLeft size={18} strokeWidth={1.75} aria-hidden="true" />
              Trước
            </button>
            <span>
              {data
                ? data.meta.totalPages === 0
                  ? "Chưa có trang kết quả"
                  : `Trang ${data.meta.page} / ${data.meta.totalPages}`
                : error?.code === "FORBIDDEN"
                  ? "Không có quyền xem dữ liệu"
                  : error?.code === "UNAUTHORIZED"
                    ? "Phiên đăng nhập đã hết hạn"
                    : error
                      ? "Không tải được dữ liệu"
                      : isLoading
                        ? "Đang tải dữ liệu…"
                        : list.status === "canceled"
                          ? "Yêu cầu đã bị hủy"
                          : "Chưa có dữ liệu"}
            </span>
            <button
              type="button"
              className="equipments-button"
              disabled={
                !data ||
                data.meta.totalPages === 0 ||
                data.meta.page >= data.meta.totalPages
              }
              onClick={() => setPage((value) => value + 1)}
            >
              Sau
              <ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </nav>
        </footer>
      </div>
      <EquipmentComplianceTable
        facilityId={facility?.id ?? null}
        facilityName={facility?.name}
        refreshSignal={complianceRefreshSignal}
      />
      {dialog && (
        <EquipmentMutationDialog
          key={`${dialog.mode}-${dialog.mode === "create" ? "new" : dialog.equipment.id}`}
          mode={dialog.mode}
          equipment={dialog.mode === "create" ? undefined : dialog.equipment}
          defaultFacility={facility}
          fixedFacility={facilityScope}
          onClose={() => setDialog(null)}
          onSuccess={handleMutationSuccess}
          onDataReload={reloadEquipmentData}
        />
      )}
    </section>
  );
}
