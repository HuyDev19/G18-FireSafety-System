import { useEffect, useRef } from "react";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Loader2,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import type {
  Equipment,
  EquipmentCompliance,
  EquipmentRequirement,
  EquipmentRequirementStatus,
} from "./equipments.types";
import { useEquipmentCompliance } from "./useEquipmentCompliance";
import "./equipmentCompliance.css";

const numberFormat = new Intl.NumberFormat("vi-VN");
const requirementStatusLabels: Record<EquipmentRequirementStatus, string> = {
  COMPLIANT: "Đạt định mức",
  NEEDS_RENEWAL_OR_REPAIR: "Cần sửa chữa/thay thế",
  MISSING: "Thiếu thiết bị",
};
const conditionLabels: Record<Equipment["condition"], string> = {
  GOOD: "Tốt",
  NEEDS_REPAIR: "Cần sửa chữa",
  NEEDS_MAINTENANCE: "Cần bảo trì",
  BROKEN: "Hư hỏng",
  EXPIRED: "Đã hết hạn",
};
const expiryLabels: Record<Equipment["expiryStatus"], string> = {
  VALID: "Còn hạn",
  EXPIRING_SOON: "Sắp hết hạn",
  EXPIRED: "Đã hết hạn",
};

function InventorySummary({ data }: { data: EquipmentCompliance }) {
  const inventory = data.inventorySummary;

  return (
    <p className="equipments-compliance-inventory">
      <strong>Tổng quan thiết bị:</strong>{" "}
      {numberFormat.format(inventory.totalQuantity)} thiết bị ·{" "}
      {numberFormat.format(inventory.validQuantity)} hợp lệ ·{" "}
      {numberFormat.format(inventory.expiringSoonQuantity)} sắp hết hạn ·{" "}
      {numberFormat.format(inventory.expiredQuantity)} hết hạn. Thiết bị sắp hết
      hạn có thể vẫn hợp lệ.
    </p>
  );
}
function RequirementRow({ item }: { item: EquipmentRequirement }) {
  const statusClass = item.isCompliant
    ? "is-compliant"
    : `is-${item.status.toLowerCase().replace(/_/g, "-")}`;
  return (
    <tr>
      <th scope="row" className="equipments-compliance-identity">
        <strong>{item.name}</strong>
        <span>{item.categoryCode}</span>
      </th>
      <td className="equipments-table-number">
        {numberFormat.format(item.minQuantity)}
      </td>
      <td className="equipments-table-number">
        {numberFormat.format(item.currentValidQuantity)}
      </td>
      <td className="equipments-table-number">
        {numberFormat.format(item.missingQuantity)}
      </td>
      <td className="equipments-table-center">
        <span
          className={`equipments-badge equipments-compliance-badge ${statusClass}`}
        >
          {requirementStatusLabels[item.status]}
        </span>
      </td>
    </tr>
  );
}

function ExtraEquipmentTable({ items }: { items: Equipment[] }) {
  if (!items.length) return null;
  return (
    <section
      className="equipments-extra-section"
      aria-labelledby="equipments-extra-title"
    >
      <h3 id="equipments-extra-title">Thiết bị ngoài danh mục bắt buộc</h3>
      <div
        className="equipments-table-scroll"
        role="region"
        aria-label="Thiết bị ngoài định mức, có thể cuộn ngang"
        tabIndex={0}
      >
        <table className="equipments-table equipments-extra-table">
          <caption className="equipments-sr-only">
            Thiết bị hiện có không thuộc danh mục bắt buộc của cơ sở
          </caption>
          <thead>
            <tr>
              <th scope="col">Thiết bị</th>
              <th className="equipments-table-number" scope="col">
                Số lượng
              </th>
              <th className="equipments-table-center" scope="col">
                Tình trạng thiết bị
              </th>
              <th className="equipments-table-center" scope="col">
                Hạn dùng
              </th>
              <th scope="col">Vị trí</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <th scope="row" className="equipments-compliance-identity">
                  <strong>{item.name}</strong>
                  <span>
                    {item.categoryCode}
                    {item.brandModel ? ` · ${item.brandModel}` : ""}
                  </span>
                </th>
                <td className="equipments-table-number">
                  {numberFormat.format(item.quantity)}
                </td>
                <td className="equipments-table-center">
                  <span
                    className={`equipments-badge equipments-condition-${item.condition.toLowerCase().replace(/_/g, "-")}`}
                  >
                    {conditionLabels[item.condition]}
                  </span>
                </td>
                <td className="equipments-table-center">
                  <span
                    className={`equipments-badge equipments-expiry-${item.expiryStatus.toLowerCase().replace(/_/g, "-")}`}
                  >
                    {expiryLabels[item.expiryStatus]}
                  </span>
                </td>
                <td>{item.locationNote.trim() || "Chưa cập nhật"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function ComplianceContent({ data }: { data: EquipmentCompliance }) {
  if (data.overallStatus === "NO_REQUIREMENTS") {
    return (
      <>
        <div className="equipments-compliance-notice" role="status">
          <Building2 size={19} aria-hidden="true" />
          <p>
            Loại hình cơ sở này chưa có định mức thiết bị bắt buộc để đối chiếu.
          </p>
        </div>
        <InventorySummary data={data} />
        <ExtraEquipmentTable items={data.extraEquipments} />
      </>
    );
  }

  return (
    <>
      <div
        className={`equipments-compliance-overview ${data.isCompliant ? "is-compliant" : "is-non-compliant"}`}
        role="status"
      >
        {data.isCompliant ? (
          <CheckCircle2 size={18} aria-hidden="true" />
        ) : (
          <ShieldAlert size={18} aria-hidden="true" />
        )}
        <span>
          {data.isCompliant
            ? "Đã đáp ứng các định mức bắt buộc"
            : "Chưa đáp ứng đầy đủ các định mức bắt buộc"}
        </span>
        <strong>
          {numberFormat.format(data.compliantCategories)} /{" "}
          {numberFormat.format(data.totalRequiredCategories)} danh mục đạt
        </strong>
      </div>
      <dl
        className="equipments-compliance-totals"
        aria-label="Tổng quan đối chiếu định mức"
      >
        <div>
          <dt>Tổng định mức yêu cầu</dt>
          <dd>{numberFormat.format(data.totalRequiredQuantity)}</dd>
        </div>
        <div>
          <dt>Số lượng đáp ứng định mức</dt>
          <dd>{numberFormat.format(data.totalValidRequiredQuantity)}</dd>
        </div>
        <div>
          <dt>Còn thiếu</dt>
          <dd>{numberFormat.format(data.totalMissingQuantity)}</dd>
        </div>
      </dl>
      <InventorySummary data={data} />
      <div
        className="equipments-table-scroll"
        role="region"
        aria-label="Bảng đối chiếu định mức thiết bị, có thể cuộn ngang"
        tabIndex={0}
      >
        <table className="equipments-table equipments-compliance-table">
          <caption className="equipments-sr-only">
            Đối chiếu số lượng thiết bị hiện có hợp lệ với định mức bắt buộc
          </caption>
          <thead>
            <tr>
              <th scope="col">Thiết bị bắt buộc</th>
              <th className="equipments-table-number" scope="col">
                Số lượng yêu cầu
              </th>
              <th className="equipments-table-number" scope="col">
                Hiện có hợp lệ
              </th>
              <th className="equipments-table-number" scope="col">
                Còn thiếu
              </th>
              <th className="equipments-table-center" scope="col">
                Trạng thái đáp ứng
              </th>
            </tr>
          </thead>
          <tbody>
            {data.requiredItems.map((item) => (
              <RequirementRow key={item.categoryCode} item={item} />
            ))}
          </tbody>
        </table>
      </div>
      <ExtraEquipmentTable items={data.extraEquipments} />
    </>
  );
}

export function EquipmentComplianceTable({
  facilityId,
  facilityName,
  refreshSignal = 0,
}: {
  facilityId: string | null;
  facilityName?: string;
  refreshSignal?: number;
}) {
  const resource = useEquipmentCompliance(facilityId);
  const observedRefreshSignal = useRef(refreshSignal);
  const data = resource.data;
  const canRetry =
    resource.error &&
    !["UNAUTHORIZED", "FORBIDDEN", "BAD_REQUEST"].includes(resource.error.code);

  useEffect(() => {
    if (observedRefreshSignal.current === refreshSignal) return;
    observedRefreshSignal.current = refreshSignal;
    resource.refresh();
  }, [refreshSignal, resource.refresh]);

  return (
    <section
      className="equipments-compliance-section"
      aria-labelledby="equipments-compliance-title"
      aria-busy={resource.status === "loading"}
    >
      <header className="equipments-compliance-heading">
        <div>
          <h2 id="equipments-compliance-title">Đối chiếu thiết bị bắt buộc</h2>
          <p>
            {data
              ? `${data.facility.name} · ${data.facility.code}`
              : facilityName || "Theo định mức loại hình cơ sở"}
          </p>
        </div>
        {data && resource.status === "success" && (
          <button
            type="button"
            className="equipments-button"
            onClick={resource.refresh}
          >
            <RefreshCw size={16} aria-hidden="true" />
            Làm mới đối chiếu
          </button>
        )}
      </header>

      {!facilityId ? (
        <div className="equipments-compliance-prompt">
          <Building2 size={23} aria-hidden="true" />
          <p>
            Chọn một cơ sở cụ thể ở bộ lọc phía trên để xem định mức và số lượng
            thiết bị hợp lệ.
          </p>
        </div>
      ) : resource.status === "loading" ? (
        <div
          className="equipments-compliance-loading"
          role="status"
          aria-label="Đang tải đối chiếu định mức"
        >
          <Loader2
            className="equipments-loading-icon"
            size={22}
            aria-hidden="true"
          />
          <span>Đang tải dữ liệu đối chiếu từ hệ thống…</span>
          <span className="equipments-compliance-skeleton" />
        </div>
      ) : resource.status === "error" ? (
        <div className="equipments-compliance-error" role="alert">
          <AlertCircle size={21} aria-hidden="true" />
          <div>
            <strong>
              {resource.error?.code === "FORBIDDEN"
                ? "Không có quyền xem đối chiếu"
                : resource.error?.code === "UNAUTHORIZED"
                  ? "Phiên đăng nhập đã hết hạn"
                  : "Chưa thể tải đối chiếu"}
            </strong>
            <p>{resource.error?.message}</p>
          </div>
          {canRetry && (
            <button
              type="button"
              className="equipments-button"
              onClick={resource.retry}
            >
              Thử lại
            </button>
          )}
        </div>
      ) : resource.status === "canceled" ? (
        <div className="equipments-compliance-empty" role="status">
          <p>Yêu cầu đối chiếu đã bị hủy.</p>
          <button
            type="button"
            className="equipments-button"
            onClick={resource.retry}
          >
            Tải lại
          </button>
        </div>
      ) : data ? (
        <ComplianceContent data={data} />
      ) : null}
    </section>
  );
}
