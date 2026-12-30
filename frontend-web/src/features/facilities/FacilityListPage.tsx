import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigationType, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowRight, Building2, ChevronLeft, ChevronRight, FileSpreadsheet, Loader2, RotateCcw, Search, X } from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { Role2Select } from '../equipments/Role2Select';
import type { Role2SelectOption } from '../equipments/role2Select.helpers';
import { FacilitiesApiError } from './facilities.api';
import type { FacilitiesQuery, FacilityListItem } from './facilities.types';
import { FacilitiesExcelImportController } from './FacilitiesExcelImportController';
import { canImportFacilitiesExcel } from './facilitiesExcel.helpers';
import { useFacilityList } from './useFacilityList';
import './facilities.css';

const riskLabels = { LOW: 'Thấp', MEDIUM: 'Trung bình', HIGH: 'Cao' } as const;
const statusLabels = { ACTIVE: 'Hoạt động', SUSPENDED: 'Tạm đình chỉ', CLOSED: 'Ngừng hoạt động' } as const;
const numberFormat = new Intl.NumberFormat('vi-VN');
const dateFormat = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' });
const filterKeys = ['search', 'district', 'facilityTypeId', 'riskLevel'] as const;
function normalize(value: string) { return value.trim().normalize('NFC'); }
function positive(value: string | null, fallback: number) {
  const parsed = Number(value);
  return value !== null && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(parsed) ? parsed : fallback;
}
function display(value?: string | null) { return value?.trim() || 'Chưa cập nhật'; }
function inspectionDate(value: string | null) {
  return value && Number.isFinite(Date.parse(value)) ? dateFormat.format(new Date(value)) : 'Chưa cập nhật';
}

function FacilityRow({ facility, returnTo }: { facility: FacilityListItem; returnTo: string }) {
  const detailPath = `/facilities/${encodeURIComponent(facility.id)}`;
  return (
    <tr>
      <th scope="row" className="facilities-identity">
        <Link to={detailPath} state={{ from: returnTo }} className="facilities-name">{display(facility.name)}</Link>
        <span className="facilities-code">{display(facility.code)}</span>
      </th>
      <td>{display(facility.facilityTypeName)}</td>
      <td className="facilities-address">
        <span>{display(facility.address)}</span>
        <span className="facilities-secondary"><span className="facilities-area-label">Địa bàn: </span>{[facility.ward, facility.district, facility.province].filter((part) => part?.trim()).join(', ') || 'Chưa cập nhật'}</span>
      </td>
      <td className="facilities-inspector">{display(facility.assignedInspector?.fullName)}</td>
      <td><span className={`facilities-badge facilities-risk-${facility.riskLevel.toLowerCase()}`}><span aria-hidden="true" />{riskLabels[facility.riskLevel]}</span></td>
      <td><span className={`facilities-badge facilities-status-${facility.status.toLowerCase()}`}>{facility.status === 'ACTIVE' && <span className="facilities-status-dot" aria-hidden="true" />}{statusLabels[facility.status]}</span></td>
      <td className="facilities-date">{facility.nextInspectionDue ? <time dateTime={facility.nextInspectionDue}>{inspectionDate(facility.nextInspectionDue)}</time> : 'Chưa cập nhật'}</td>
      <td><Link className="facilities-detail-link" to={detailPath} state={{ from: returnTo }} aria-label={`Xem chi tiết ${facility.name}`}>
        Xem chi tiết <ArrowRight size={15} aria-hidden="true" />
      </Link></td>
    </tr>
  );
}

export function FacilityListPage() {
  const user = useAuthStore((state) => state.user);
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigationType = useNavigationType();
  const ownQueryUpdate = useRef<string | null>(null);
  const updateSearchParams = useCallback((next: URLSearchParams, replace = false) => {
    ownQueryUpdate.current = next.toString();
    setSearchParams(next, { replace });
  }, [setSearchParams]);
  const [isComposing, setIsComposing] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const [isExcelDialogOpen, setIsExcelDialogOpen] = useState(false);
  const parsed = useMemo(() => {
    const rawRisk = normalize(searchParams.get('riskLevel') ?? '');
    const validRisk = rawRisk === '' || rawRisk === 'LOW' || rawRisk === 'MEDIUM' || rawRisk === 'HIGH';
    const query: FacilitiesQuery = {
      page: positive(searchParams.get('page'), 1), limit: positive(searchParams.get('limit'), 20),
      search: normalize(searchParams.get('search') ?? ''), district: normalize(searchParams.get('district') ?? ''),
      facilityTypeId: normalize(searchParams.get('facilityTypeId') ?? ''),
      riskLevel: rawRisk === 'LOW' || rawRisk === 'MEDIUM' || rawRisk === 'HIGH' ? rawRisk : '',
    };
    return { query, rawRisk, validRisk };
  }, [searchParams]);
  const { query } = parsed;
  const urlSearch = searchParams.get('search') ?? '';
  const urlDistrict = searchParams.get('district') ?? '';
  const [draft, setDraft] = useState({ key: location.key, search: urlSearch, district: urlDistrict });
  // Keep raw input through our own URL writes; history/external navigation restores URL values.
  const preserveDraft = navigationType !== 'POP' && ownQueryUpdate.current === searchParams.toString();
  const inputs = draft.key === location.key || preserveDraft
    ? draft : { key: location.key, search: urlSearch, district: urlDistrict };
  useEffect(() => {
    setDraft((current) => current.key === location.key ? current : {
      key: location.key,
      search: preserveDraft ? current.search : urlSearch,
      district: preserveDraft ? current.district : urlDistrict,
    });
    ownQueryUpdate.current = null;
  }, [location.key, preserveDraft, urlSearch, urlDistrict]);
  const pending = normalize(inputs.search) !== query.search || normalize(inputs.district) !== query.district;
  const { list, types, listAttempt, retryList, retryTypes } = useFacilityList(query, !pending && parsed.validRisk, location.key);
  const canImportExcel = canImportFacilitiesExcel(user?.role);

  function changeFilters(patch: Partial<Record<typeof filterKeys[number], string>>, replace = false) {
    const next = new URLSearchParams(searchParams);
    const values = { search: inputs.search, district: inputs.district, facilityTypeId: query.facilityTypeId ?? '', riskLevel: parsed.rawRisk, ...patch };
    for (const field of filterKeys) {
      const value = normalize(values[field]);
      if (value) next.set(field, value); else next.delete(field);
    }
    next.delete('page');
    updateSearchParams(next, replace);
  }
  function changePage(page: number, replace = false) {
    const next = new URLSearchParams(searchParams);
    if (page > 1) next.set('page', String(page)); else next.delete('page');
    updateSearchParams(next, replace);
  }
  function clearFilters() {
    setDraft({ key: location.key, search: '', district: '' });
    changeFilters({ search: '', district: '', facilityTypeId: '', riskLevel: '' });
    searchInput.current?.focus();
  }

  useEffect(() => {
    if (!pending || isComposing) return;
    const timer = window.setTimeout(() => {
      const next = new URLSearchParams(searchParams);
      for (const [field, value] of [['search', inputs.search], ['district', inputs.district]]) {
        const normalized = normalize(value);
        if (normalized) next.set(field, normalized); else next.delete(field);
      }
      next.delete('page');
      updateSearchParams(next, true);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [pending, isComposing, inputs.search, inputs.district, searchParams, updateSearchParams]);

  useEffect(() => {
    const next = new URLSearchParams(searchParams);
    let changed = false;
    for (const [field, value] of [['page', query.page], ['limit', query.limit]] as const) {
      if (next.has(field) && next.get(field) !== String(value)) { next.set(field, String(value)); changed = true; }
    }
    if (changed) updateSearchParams(next, true);
  }, [query.page, query.limit, searchParams, updateSearchParams]);

  const result = list.data;
  const targetPage = result ? Math.max(1, Math.min(result.meta.page, result.meta.totalPages)) : query.page ?? 1;
  const correctingPage = !!result && query.page !== targetPage;
  useEffect(() => {
    if (!correctingPage) return;
    const next = new URLSearchParams(searchParams);
    if (targetPage > 1) next.set('page', String(targetPage)); else next.delete('page');
    updateSearchParams(next, true);
  }, [correctingPage, targetPage, searchParams, updateSearchParams]);

  const data = !correctingPage && !pending && parsed.validRisk ? result : null;
  const error = parsed.validRisk ? list.error : new FacilitiesApiError('BAD_REQUEST');
  const isLoading = !error && (pending || correctingPage || list.status === 'loading');
  const filtered = !!(query.search || query.district || query.facilityTypeId || parsed.rawRisk);
  const canClear = filtered || !!(inputs.search || inputs.district);
  const canRetry = error && !['UNAUTHORIZED', 'FORBIDDEN', 'BAD_REQUEST'].includes(error.code);
  const typeOptions = types.data ?? [];
  const unknownSelectedType = !!query.facilityTypeId && !typeOptions.some((type) => type.id === query.facilityTypeId);
  const typeSelectOptions = useMemo<Role2SelectOption[]>(() => [
    { value: '', label: types.status === 'loading' ? 'Đang tải loại hình…' : 'Tất cả' },
    ...(unknownSelectedType ? [{ value: query.facilityTypeId ?? '', label: 'Loại hình trong bộ lọc' }] : []),
    ...typeOptions.map((type) => ({ value: type.id, label: type.name })),
  ], [query.facilityTypeId, typeOptions, types.status, unknownSelectedType]);
  const riskSelectOptions = useMemo<Role2SelectOption[]>(() => [
    { value: '', label: 'Tất cả' },
    ...(!parsed.validRisk ? [{ value: parsed.rawRisk, label: 'Giá trị không hợp lệ', disabled: true }] : []),
    { value: 'LOW', label: 'Thấp' },
    { value: 'MEDIUM', label: 'Trung bình' },
    { value: 'HIGH', label: 'Cao' },
  ], [parsed.rawRisk, parsed.validRisk]);
  const rowStart = data && data.data.length ? (data.meta.page - 1) * data.meta.limit + 1 : 0;
  const rowEnd = data && data.data.length ? rowStart + data.data.length - 1 : 0;
  const returnTo = `${location.pathname}${location.search}`;

  return (
    <section className="facilities-page facilities-list-page" aria-labelledby="facilities-title">
      <header className="facilities-page-heading">
        <div>
          <h1 id="facilities-title">{user?.role === 'OWNER' ? 'Cơ sở của tôi' : 'Quản lý cơ sở PCCC'}</h1>
          <p>Tra cứu hồ sơ, rủi ro và thời hạn kiểm tra.</p>
        </div>
        {canImportExcel && <button type="button" className="facilities-button facilities-excel-open"
          onClick={() => setIsExcelDialogOpen(true)}>
          <FileSpreadsheet size={17} strokeWidth={1.75} aria-hidden="true" />Nhập Excel
        </button>}
      </header>

      {canImportExcel && <FacilitiesExcelImportController
        open={isExcelDialogOpen}
        onClose={() => setIsExcelDialogOpen(false)}
        listAttempt={listAttempt}
        listStatus={list.status}
        validRiskFilter={parsed.validRisk}
        retryList={retryList}
      />}

      <div className="facilities-panel">
        <form className="facilities-filters" aria-label="Tìm kiếm và lọc cơ sở" onSubmit={(event) => { event.preventDefault(); if (!isComposing) changeFilters({}); }}>
          <div className="facilities-search-field">
            <label htmlFor="facilities-search">Tìm kiếm cơ sở</label>
            <div className="facilities-search-control">
              <Search size={18} strokeWidth={1.75} aria-hidden="true" />
              <input ref={searchInput} id="facilities-search" type="search" autoComplete="off" placeholder="Mã, tên, địa chỉ, chủ cơ sở"
                value={inputs.search} onCompositionStart={() => setIsComposing(true)} onCompositionEnd={() => setIsComposing(false)}
                onChange={(event) => setDraft({ ...inputs, search: event.target.value })} />
              {inputs.search && <button type="button" onClick={() => { changeFilters({ search: '' }); setDraft({ ...inputs, search: '' }); searchInput.current?.focus(); }} aria-label="Xóa từ khóa tìm kiếm"><X size={18} aria-hidden="true" /></button>}
            </div>
          </div>
          <div className="facilities-field facilities-district-field">
            <label htmlFor="facilities-district">Quận/huyện</label>
            <input id="facilities-district" type="text" placeholder="Nhập tên quận/huyện" value={inputs.district}
              aria-describedby="facilities-district-help" onCompositionStart={() => setIsComposing(true)} onCompositionEnd={() => setIsComposing(false)}
              onChange={(event) => setDraft({ ...inputs, district: event.target.value })} />
          </div>
          <div className="facilities-field">
            <label htmlFor="facilities-type">Loại hình cơ sở</label>
            <Role2Select id="facilities-type" label="Loại hình cơ sở" value={query.facilityTypeId ?? ''}
              options={typeSelectOptions} disabled={types.status === 'loading'} invalid={!!types.error}
              describedBy={types.error ? 'facilities-type-error' : undefined}
              onChange={(facilityTypeId) => changeFilters({ facilityTypeId })} />
          </div>
          <div className="facilities-field">
            <label htmlFor="facilities-risk">Mức độ rủi ro</label>
            <Role2Select id="facilities-risk" label="Mức độ rủi ro" value={parsed.rawRisk} options={riskSelectOptions}
              invalid={!parsed.validRisk} onChange={(riskLevel) => changeFilters({ riskLevel })} />
          </div>
          <button type="button" className="facilities-button facilities-reset" disabled={!canClear} onClick={clearFilters}><RotateCcw size={16} aria-hidden="true" />Xóa bộ lọc</button>
          <p id="facilities-district-help" className="facilities-filter-help">Quận/huyện được đối chiếu theo tên chính xác trong hồ sơ cơ sở.</p>
          {types.error && <div id="facilities-type-error" className="facilities-type-error" role="alert"><span>Không thể tải loại hình. {types.error.message}</span>
            {!['UNAUTHORIZED', 'FORBIDDEN'].includes(types.error.code) && <button type="button" className="facilities-text-button" onClick={retryTypes}>Tải lại loại hình</button>}
          </div>}
          {types.status === 'canceled' && <button type="button" className="facilities-text-button" onClick={retryTypes}>Tải lại loại hình</button>}
        </form>

        <p className="facilities-scope facilities-list-summary" aria-live="polite" aria-atomic="true">
          {data ? <>
            <span className="facilities-list-total"><strong>{numberFormat.format(data.meta.total)}</strong> cơ sở</span>{' '}
            <span><span aria-hidden="true">· </span>Phù hợp trong phạm vi được cấp quyền</span>
          </> : 'Danh sách và số liệu được giới hạn theo phạm vi truy cập của bạn.'}
        </p>

        <div className="facilities-results" aria-busy={isLoading}>
          {isLoading ? (
            <div className="facilities-state" role="status"><Loader2 className="facilities-loading-icon" size={26} aria-hidden="true" /><h2>{pending ? 'Đang cập nhật bộ lọc…' : 'Đang tải danh sách cơ sở…'}</h2><p>Vui lòng chờ trong giây lát.</p></div>
          ) : error ? (
            <div className="facilities-state facilities-error" role="alert"><AlertCircle size={28} aria-hidden="true" /><h2>
              {error.code === 'FORBIDDEN' ? 'Không có quyền xem danh sách cơ sở'
                : error.code === 'UNAUTHORIZED' ? 'Phiên đăng nhập đã hết hạn' : 'Chưa thể hiển thị danh sách'}
            </h2><p>{error.message}</p>
              {canRetry && <button type="button" className="facilities-button" onClick={retryList}>Thử lại</button>}
              {error.code === 'BAD_REQUEST' && canClear && <button type="button" className="facilities-button" onClick={clearFilters}>Xóa bộ lọc</button>}
            </div>
          ) : list.status === 'canceled' ? (
            <div className="facilities-state" role="status"><h2>Yêu cầu đã được hủy</h2><button type="button" className="facilities-button" onClick={retryList}>Tải lại danh sách</button></div>
          ) : data && data.data.length === 0 ? (
            <div className="facilities-state" role="status"><Building2 size={30} aria-hidden="true" /><h2>{filtered ? 'Không tìm thấy cơ sở phù hợp' : 'Chưa có cơ sở trong phạm vi quản lý'}</h2>
              <p>{filtered ? 'Hãy thay đổi từ khóa hoặc xóa bộ lọc để tìm lại.' : 'Danh sách sẽ hiển thị khi có cơ sở được cấp quyền truy cập cho tài khoản của bạn.'}</p>
              {filtered && <button type="button" className="facilities-button" onClick={clearFilters}>Xóa bộ lọc</button>}
            </div>
          ) : data ? (
            <div className="facilities-table-scroll" role="region" aria-label="Bảng cơ sở PCCC, có thể cuộn ngang" tabIndex={0}>
              <table className="facilities-table"><caption className="facilities-sr-only">Danh sách cơ sở PCCC trong phạm vi được cấp quyền</caption>
                <thead><tr>{['Cơ sở', 'Loại hình', 'Địa chỉ', 'Cán bộ phụ trách', 'Mức rủi ro', 'Trạng thái', 'Hạn kiểm tra', 'Thao tác'].map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
                <tbody>{data.data.map((facility) => <FacilityRow key={facility.id} facility={facility} returnTo={returnTo} />)}</tbody>
              </table>
            </div>
          ) : null}
        </div>

        <footer className="facilities-pagination">
          {data && <p aria-live="polite">Hiển thị {numberFormat.format(rowStart)}–{numberFormat.format(rowEnd)} trên {numberFormat.format(data.meta.total)} cơ sở</p>}
          <nav aria-label="Phân trang cơ sở">
            <button type="button" className="facilities-button" disabled={!data || data.meta.totalPages === 0 || data.meta.page <= 1} onClick={() => changePage((data?.meta.page ?? 1) - 1)}><ChevronLeft size={18} strokeWidth={1.75} aria-hidden="true" />Trước</button>
            <span>{data ? data.meta.totalPages === 0 ? 'Chưa có trang kết quả' : `Trang ${data.meta.page} / ${data.meta.totalPages}`
              : error?.code === 'FORBIDDEN' ? 'Không có quyền xem dữ liệu'
                : error?.code === 'UNAUTHORIZED' ? 'Phiên đăng nhập đã hết hạn'
                  : error ? 'Không tải được dữ liệu'
                    : isLoading ? 'Đang tải dữ liệu…' : list.status === 'canceled' ? 'Yêu cầu đã bị hủy' : 'Chưa có dữ liệu'}</span>
            <button type="button" className="facilities-button" disabled={!data || data.meta.totalPages === 0 || data.meta.page >= data.meta.totalPages} onClick={() => changePage((data?.meta.page ?? 1) + 1)}>Sau<ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" /></button>
          </nav>
        </footer>
      </div>
    </section>
  );
}
