import { useEffect, useId, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { Role2Select } from '../equipments/Role2Select';
import { useFacilityViolations } from './useFacilityViolations';
import { captureViolationSession, isViolationSessionCurrent, type ViolationSession } from './facilityViolations.permissions';
import { violationSeverities, violationStatuses, type ViolationSeverity, type ViolationStatus } from './facilityViolations.types';
import { canRetryViolation, violationNumberFormat, violationSeverityLabels, violationStatusLabels, type ViolationFacilityContext } from './facilityViolations.presentation';
import { FacilityViolationsList } from './FacilityViolationsList';
import { FacilityViolationDetailDialog } from './FacilityViolationDetailDialog';
import './facilityViolations.css';

const statusOptions = [{ value: '', label: 'Tất cả trạng thái' }, ...violationStatuses.map((value) => ({ value, label: violationStatusLabels[value] }))];
const severityOptions = [{ value: '', label: 'Tất cả mức độ' }, ...violationSeverities.map((value) => ({ value, label: violationSeverityLabels[value] }))];

export function FacilityViolationsPanel({ facility, navigationKey, refreshVersion = 0, onRefreshFacility }: {
  facility: ViolationFacilityContext; navigationKey: string; refreshVersion?: number; onRefreshFacility?: () => void;
}) {
  const session = useAuthStore();
  const id = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const returnFocus = useRef<ViolationSession | null>(null);
  const [filters, setFilters] = useState<{ status: ViolationStatus | ''; severity: ViolationSeverity | ''; page: number }>({ status: '', severity: '', page: 1 });
  const [selected, setSelected] = useState<{ id: string; owner: ViolationSession } | null>(null);
  const [notice, setNotice] = useState<ViolationSession | null>(null);
  const { list, retry, refresh } = useFacilityViolations({ facilityId: facility.id, page: filters.page,
    status: filters.status || undefined, severity: filters.severity || undefined }, true, navigationKey);
  useEffect(() => {
    setSelected(null);
    setNotice(null);
    setFilters({ status: '', severity: '', page: 1 });
  }, [facility.id, navigationKey, session.user, session.token, session.refreshToken, session.isMfaAuthenticated]);
  useEffect(() => {
    if (selected || !returnFocus.current) return;
    const owner = returnFocus.current;
    const frame = requestAnimationFrame(() => {
      returnFocus.current = null;
      if (isViolationSessionCurrent(owner)) {
        (openerRef.current?.isConnected ? openerRef.current : headingRef.current)?.focus();
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [selected]);
  const observedRefresh = useRef(refreshVersion);
  useEffect(() => {
    if (observedRefresh.current === refreshVersion) return;
    observedRefresh.current = refreshVersion;
    refresh();
  }, [refreshVersion, refresh]);
  const result = list.data;
  const targetPage = result ? Math.max(1, Math.min(result.meta.page, result.meta.totalPages)) : filters.page;
  const correctingPage = !!result && targetPage !== filters.page;
  useEffect(() => {
    if (correctingPage) setFilters((current) => ({ ...current, page: targetPage }));
  }, [correctingPage, targetPage]);
  const data = correctingPage ? null : result;
  const loading = list.status === 'loading' || correctingPage;
  const filtered = !!(filters.status || filters.severity);
  const clear = () => setFilters({ status: '', severity: '', page: 1 });
  const selectedCurrent = selected && isViolationSessionCurrent(selected.owner);

  return <section className="facility-violations" aria-labelledby={id + '-title'}>
    <div className="violation-heading"><div><h2 ref={headingRef} tabIndex={-1} id={id + '-title'}>Vi phạm PCCC</h2>
      <p role="status" aria-live="polite">{data ? <>{violationNumberFormat.format(data.meta.total)} vi phạm{filtered ? ' phù hợp bộ lọc' : ' được ghi nhận'}</> : loading ? 'Đang tải danh sách…' : 'Theo dõi vi phạm và tình trạng khắc phục.'}</p>
    </div><button type="button" className="violation-button" disabled={loading || list.status === 'idle'} onClick={() => { refresh(); onRefreshFacility?.(); }} aria-label="Làm mới danh sách vi phạm">
      <RefreshCw size={18} strokeWidth={1.75} aria-hidden="true" />Làm mới</button></div>
    {notice && isViolationSessionCurrent(notice) && <p className="violation-upload-success" role="status">Đã nộp minh chứng thành công.{list.error ? ' Chưa tải lại được danh sách vi phạm.' : ''}</p>}
    <div className="violation-filters">
      <div><label htmlFor={id + '-status'}>Trạng thái</label><Role2Select id={id + '-status'} label="Trạng thái vi phạm" value={filters.status} options={statusOptions}
        onChange={(value) => setFilters((current) => ({ ...current, status: value as ViolationStatus | '', page: 1 }))} /></div>
      <div><label htmlFor={id + '-severity'}>Mức độ</label><Role2Select id={id + '-severity'} label="Mức độ vi phạm" value={filters.severity} options={severityOptions}
        onChange={(value) => setFilters((current) => ({ ...current, severity: value as ViolationSeverity | '', page: 1 }))} /></div>
      {filtered && <button type="button" className="violation-button" onClick={clear}>Xóa bộ lọc</button>}
    </div>
    <div aria-busy={loading}>
      {loading ? <div className="violation-state" role="status">Đang tải vi phạm…</div>
        : list.error ? <div className="violation-state" role="alert"><p>{list.error.message}</p>
          {canRetryViolation(list.error.code) && <button type="button" className="violation-button" onClick={retry}>Thử lại danh sách</button>}</div>
        : data?.data.length ? <FacilityViolationsList rows={data.data} onSelect={(violationId) => {
          openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          setSelected({ id: violationId, owner: captureViolationSession() });
        }} />
        : data ? <div className="violation-state"><h3>{filtered ? 'Không có vi phạm phù hợp bộ lọc' : 'Cơ sở chưa có vi phạm được ghi nhận'}</h3>
          <p>{filtered ? 'Thử chọn trạng thái hoặc mức độ khác.' : 'Các vi phạm được ghi nhận sẽ hiển thị tại đây.'}</p>
          {filtered && <button type="button" className="violation-button" onClick={clear}>Xóa bộ lọc</button>}</div>
        : <div className="violation-state" role="status">Phiên đăng nhập đã thay đổi. Vui lòng kiểm tra lại phiên đăng nhập.</div>}
    </div>
    {data && data.meta.totalPages > 0 && <nav className="violation-pagination" aria-label="Phân trang vi phạm">
      <span>Trang {violationNumberFormat.format(data.meta.page)} / {violationNumberFormat.format(data.meta.totalPages)}</span>
      <div><button type="button" className="violation-button" disabled={data.meta.page <= 1} onClick={() => setFilters((current) => ({ ...current, page: current.page - 1 }))}>
        <ChevronLeft size={16} aria-hidden="true" />Trước</button>
      <button type="button" className="violation-button" disabled={data.meta.page >= data.meta.totalPages} onClick={() => setFilters((current) => ({ ...current, page: current.page + 1 }))}>
        Sau<ChevronRight size={16} aria-hidden="true" /></button></div>
    </nav>}
    {selectedCurrent && <FacilityViolationDetailDialog key={selected.id} facility={facility} violationId={selected.id}
      navigationKey={navigationKey} refreshVersion={refreshVersion} onClose={() => { returnFocus.current = selected.owner; setSelected(null); }}
      onUploaded={() => { setNotice(captureViolationSession()); refresh(); }}
      listRefreshError={notice && isViolationSessionCurrent(notice) ? list.error?.message : undefined} />}
  </section>;
}
