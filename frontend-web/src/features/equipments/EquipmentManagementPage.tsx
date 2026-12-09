import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ChevronLeft, ChevronRight, Loader2, RotateCcw, Search, Wrench } from 'lucide-react';
import { EquipmentComplianceTable } from './EquipmentComplianceTable';
import { EquipmentFacilityFilter } from './EquipmentFacilityFilter';
import type { EquipmentCondition, EquipmentExpiryStatus, EquipmentQuery } from './equipments.types';
import { useEquipments } from './useEquipments';
import './equipments.css';

const pageSize = 10;
const conditionLabels: Record<EquipmentCondition, string> = {
  GOOD: 'Tốt',
  NEEDS_REPAIR: 'Cần sửa chữa',
  NEEDS_MAINTENANCE: 'Cần bảo trì',
  BROKEN: 'Hư hỏng',
  EXPIRED: 'Đã hết hạn',
};
const expiryLabels: Record<EquipmentExpiryStatus, string> = {
  VALID: 'Còn hạn',
  EXPIRING_SOON: 'Sắp hết hạn',
  EXPIRED: 'Đã hết hạn',
};
const dateFormat = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
const numberFormat = new Intl.NumberFormat('vi-VN');
const normalize = (value: string) => value.trim().normalize('NFC');

function formatDate(value: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return 'Chưa cập nhật';
  return dateFormat.format(new Date(value));
}

export function EquipmentManagementPage() {
  const [searchDraft, setSearchDraft] = useState('');
  const [search, setSearch] = useState('');
  const [facility, setFacility] = useState<{ id: string; code: string; name: string } | null>(null);
  const [condition, setCondition] = useState<EquipmentCondition | ''>('');
  const [expiringSoon, setExpiringSoon] = useState(false);
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = normalize(searchDraft);
      setSearch((current) => current === next ? current : next);
      if (normalize(searchDraft) !== search) setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchDraft, search]);

  const searchPending = normalize(searchDraft) !== search;
  const query = useMemo<EquipmentQuery>(() => ({
    page,
    limit: pageSize,
    ...(search ? { search } : {}),
    ...(facility ? { facilityId: facility.id } : {}),
    ...(condition ? { condition } : {}),
    ...(expiringSoon ? { expiringWithinDays: 30, includeExpired: false } : {}),
  }), [page, search, facility, condition, expiringSoon]);
  const list = useEquipments(query, { enabled: !searchPending });
  const result = list.data;
  const correctingPage = !!result && (result.meta.totalPages === 0 ? page !== 1 : page > result.meta.totalPages);

  useEffect(() => {
    if (!correctingPage || !result) return;
    setPage(result.meta.totalPages === 0 ? 1 : result.meta.totalPages);
  }, [correctingPage, result]);

  const data = searchPending || correctingPage ? null : result;
  const error = list.error;
  const canRetry = error && !['UNAUTHORIZED', 'FORBIDDEN', 'BAD_REQUEST'].includes(error.code);
  const hasFilters = !!(searchDraft || facility || condition || expiringSoon);
  const rowStart = data && data.data.length ? (data.meta.page - 1) * data.meta.limit + 1 : 0;
  const rowEnd = data && data.data.length ? rowStart + data.data.length - 1 : 0;
  const isLoading = searchPending || correctingPage || list.status === 'loading';

  function resetFilters() {
    setSearchDraft('');
    setSearch('');
    setFacility(null);
    setCondition('');
    setExpiringSoon(false);
    setPage(1);
  }

  return (
    <section className="equipments-page" aria-labelledby="equipments-title">
      <header className="equipments-heading">
        <h1 id="equipments-title">Quản lý thiết bị PCCC</h1>
        <p>Theo dõi tình trạng, cơ sở quản lý và thời hạn thiết bị.</p>
      </header>

      <div className="equipments-panel">
        <form className="equipments-filters" aria-label="Tìm kiếm và lọc thiết bị" onSubmit={(event) => event.preventDefault()}>
          <div className="equipments-field equipments-search-field">
            <label htmlFor="equipments-search">Tìm kiếm thiết bị</label>
            <div className="equipments-search-control">
              <Search size={18} aria-hidden="true" />
              <input id="equipments-search" type="search" autoComplete="off" placeholder="Tên, mã danh mục, model hoặc số sê-ri"
                value={searchDraft} onChange={(event) => setSearchDraft(event.target.value)} />
            </div>
          </div>
          <EquipmentFacilityFilter value={facility} onChange={(value) => { setFacility(value); setPage(1); }} />
          <div className="equipments-field">
            <label htmlFor="equipments-condition">Tình trạng thiết bị</label>
            <select id="equipments-condition" value={condition} onChange={(event) => {
              setCondition(event.target.value as EquipmentCondition | '');
              setPage(1);
            }}>
              <option value="">Tất cả tình trạng</option>
              {(Object.keys(conditionLabels) as EquipmentCondition[]).map((value) => (
                <option key={value} value={value}>{conditionLabels[value]}</option>
              ))}
            </select>
          </div>
          <label className="equipments-expiring-filter">
            <input type="checkbox" checked={expiringSoon} onChange={(event) => { setExpiringSoon(event.target.checked); setPage(1); }} />
            <span>Sắp hết hạn trong 30 ngày</span>
          </label>
          <button type="button" className="equipments-button equipments-reset" disabled={!hasFilters} onClick={resetFilters}>
            <RotateCcw size={16} aria-hidden="true" />Đặt lại bộ lọc
          </button>
        </form>

        <p className="equipments-scope" aria-live="polite" aria-atomic="true">
          {data ? <><strong>{numberFormat.format(data.meta.total)}</strong> thiết bị trong phạm vi được cấp quyền</> : 'Danh sách được giới hạn theo quyền truy cập của tài khoản.'}
        </p>

        <div className="equipments-results" aria-busy={isLoading}>
          {isLoading ? (
            <div className="equipments-state" role="status"><Loader2 className="equipments-loading-icon" size={26} aria-hidden="true" /><h2>{searchPending ? 'Đang cập nhật tìm kiếm…' : 'Đang tải danh sách thiết bị…'}</h2><p>Vui lòng chờ trong giây lát.</p></div>
          ) : error ? (
            <div className="equipments-state equipments-error" role="alert"><AlertCircle size={28} aria-hidden="true" /><h2>Chưa thể hiển thị danh sách</h2><p>{error.message}</p>
              {canRetry && <button type="button" className="equipments-button" onClick={list.retry}>Thử lại</button>}
            </div>
          ) : list.status === 'canceled' ? (
            <div className="equipments-state" role="status"><h2>Yêu cầu đã được hủy</h2><button type="button" className="equipments-button" onClick={list.retry}>Tải lại danh sách</button></div>
          ) : data && data.data.length === 0 ? (
            <div className="equipments-state"><Wrench size={30} aria-hidden="true" /><h2>{hasFilters ? 'Không tìm thấy thiết bị phù hợp' : 'Chưa có thiết bị trong phạm vi quản lý'}</h2>
              <p>{hasFilters ? 'Hãy điều chỉnh từ khóa hoặc bộ lọc để tìm lại.' : 'Danh sách sẽ hiển thị khi có thiết bị trong phạm vi được cấp quyền.'}</p>
              {hasFilters && <button type="button" className="equipments-button" onClick={resetFilters}>Đặt lại bộ lọc</button>}
            </div>
          ) : data ? (
            <div className="equipments-table-scroll" role="region" aria-label="Bảng thiết bị PCCC, có thể cuộn ngang" tabIndex={0}>
              <table className="equipments-table">
                <caption className="equipments-sr-only">Danh sách thiết bị phòng cháy chữa cháy trong phạm vi được cấp quyền</caption>
                <thead><tr>{['Thiết bị', 'Cơ sở', 'Số lượng', 'Tình trạng thiết bị', 'Tình trạng hạn dùng', 'Ngày hết hạn', 'Vị trí'].map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
                <tbody>{data.data.map((equipment) => (
                  <tr key={equipment.id}>
                    <th scope="row" className="equipments-identity">
                      <strong>{equipment.name}</strong>
                      <span>{equipment.categoryCode}{equipment.brandModel ? ` · ${equipment.brandModel}` : ''}</span>
                      {equipment.serialNo && <small>Sê-ri: {equipment.serialNo}</small>}
                    </th>
                    <td className="equipments-facility-cell">
                      <strong>{equipment.facility?.name ?? 'Cơ sở trong phạm vi được cấp quyền'}</strong>
                      {equipment.facility?.code && <span>{equipment.facility.code}</span>}
                    </td>
                    <td>{numberFormat.format(equipment.quantity)}</td>
                    <td><span className={`equipments-badge equipments-condition-${equipment.condition.toLowerCase().replace(/_/g, '-')}`}>{conditionLabels[equipment.condition]}</span></td>
                    <td><span className={`equipments-badge equipments-expiry-${equipment.expiryStatus.toLowerCase().replace(/_/g, '-')}`}>{expiryLabels[equipment.expiryStatus]}</span></td>
                    <td><time dateTime={equipment.expiresAt}>{formatDate(equipment.expiresAt)}</time></td>
                    <td>{equipment.locationNote.trim() || 'Chưa cập nhật'}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : null}
        </div>

        <footer className="equipments-pagination">
          <p aria-live="polite">{data ? `Hiển thị ${numberFormat.format(rowStart)}–${numberFormat.format(rowEnd)} trên ${numberFormat.format(data.meta.total)} thiết bị` : 'Kết quả được phân trang trên máy chủ'}</p>
          <nav aria-label="Phân trang thiết bị">
            <button type="button" className="equipments-button" disabled={!data || data.meta.totalPages === 0 || data.meta.page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}><ChevronLeft size={16} aria-hidden="true" />Trước</button>
            <span>{data ? data.meta.totalPages === 0 ? 'Không có trang dữ liệu' : `Trang ${data.meta.page} / ${data.meta.totalPages}` : 'Đang chờ dữ liệu'}</span>
            <button type="button" className="equipments-button" disabled={!data || data.meta.totalPages === 0 || data.meta.page >= data.meta.totalPages} onClick={() => setPage((value) => value + 1)}>Sau<ChevronRight size={16} aria-hidden="true" /></button>
          </nav>
        </footer>
      </div>
      <EquipmentComplianceTable facilityId={facility?.id ?? null} facilityName={facility?.name} />
    </section>
  );
}
