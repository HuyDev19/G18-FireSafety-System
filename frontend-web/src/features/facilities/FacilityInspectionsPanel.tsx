import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { normalizePdfHash, PDF_HASH_PARAM } from '../inspections/pc03/verification';
import { useFacilityInspections, useInspectionSession } from './useFacilityInspections';
import type { FacilityInspection } from './facilityInspections.api';
import './facility-inspections.css';

interface Props { facilityId: string; active?: boolean; navigationKey?: string }
const statusLabels: Record<FacilityInspection['status'], string> = {
  DRAFT: 'Bản nháp', SUBMITTED: 'Chờ duyệt', APPROVED: 'Đã duyệt', REJECTED: 'Đã trả lại',
};
const resultLabels: Record<string, string> = { PASSED: 'Đạt', CONDITIONAL: 'Đạt có điều kiện', FAILED: 'Không đạt' };
const dateFormat = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh',
});
const deadlineFormat = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh',
});
const numberFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
function DateValue({ value, dayOnly = false }: { value: string | null; dayOnly?: boolean }) {
  return value ? <time dateTime={value}>{(dayOnly ? deadlineFormat : dateFormat).format(new Date(value))}</time> : <>Chưa cập nhật</>;
}
function InspectionRow({ row, internal }: { row: FacilityInspection; internal: boolean }) {
  const hash = row.status === 'APPROVED' ? normalizePdfHash(row.pdfHash) : null;
  return <tr role="row">
    <th scope="row" role="rowheader">
      {internal ? <Link className="inspections-link" to={`/inspections/detail/${encodeURIComponent(row.id)}`}>Xem biên bản PC03</Link>
        : <strong>Biên bản PC03</strong>}
      <span className={`inspections-badge inspections-status-${row.status.toLowerCase()}`}>{statusLabels[row.status]}</span>
      {hash && <Link className="inspections-link inspections-verification" to={`/tra-cuu?${PDF_HASH_PARAM}=${encodeURIComponent(hash)}`}>Đối chiếu biên bản</Link>}
    </th>
    <td role="cell"><span className="inspections-mobile-label">Kết quả và điểm</span>
      <strong className={row.result === 'FAILED' ? 'inspections-failed' : undefined}>{resultLabels[row.result] ?? row.result}</strong>
      <span className="inspections-secondary">Điểm kiểm tra: {numberFormat.format(row.score)}</span>
    </td>
    <td role="cell"><span className="inspections-mobile-label">Thời gian và hạn khắc phục</span>
      <dl>
        <div><dt>Bắt đầu</dt><dd><DateValue value={row.startedAt} /></dd></div>
        <div><dt>Kết thúc</dt><dd><DateValue value={row.finishedAt} /></dd></div>
        <div><dt>Phê duyệt</dt><dd><DateValue value={row.approvedAt} /></dd></div>
        <div><dt>Hạn khắc phục</dt><dd><DateValue value={row.remediationDeadline} dayOnly /></dd></div>
      </dl>
    </td>
    <td role="cell"><span className="inspections-mobile-label">Cán bộ</span>
      <dl><div><dt>Kiểm tra</dt><dd>{row.inspector.fullName.trim() || 'Chưa cập nhật'}</dd></div>
        <div><dt>Phê duyệt</dt><dd>{row.approvedBy?.fullName.trim() || 'Chưa cập nhật'}</dd></div></dl>
    </td>
  </tr>;
}
/** Session/facility boundaries reset pagination and remove the previous account's rows synchronously. */
export function FacilityInspectionsPanel({ facilityId, active = false, navigationKey = '' }: Props) {
  const owner = useInspectionSession();
  const boundary = useRef({ owner, facilityId, revision: 0 });
  if (boundary.current.owner !== owner || boundary.current.facilityId !== facilityId) {
    boundary.current = { owner, facilityId, revision: boundary.current.revision + 1 };
  }
  return <InspectionsContent key={boundary.current.revision} facilityId={facilityId} active={active} navigationKey={navigationKey} />;
}
function InspectionsContent({ facilityId, active, navigationKey }: Required<Props>) {
  const id = useId();
  const owner = useInspectionSession();
  const [page, setPage] = useState(1);
  const list = useFacilityInspections(facilityId, page, active, navigationKey);
  const targetPage = list.data ? Math.max(1, Math.min(page, list.data.meta.totalPages)) : page;
  const correcting = targetPage !== page;
  useEffect(() => { if (correcting) setPage(targetPage); }, [correcting, targetPage]);
  const data = correcting ? null : list.data;
  const busy = list.loading || correcting;
  const internal = owner.user?.role === 'ADMIN' || owner.user?.role === 'LEADER' || owner.user?.role === 'INSPECTOR';
  const retryable = list.error && !['BAD_REQUEST', 'UNAUTHORIZED', 'FORBIDDEN', 'NOT_FOUND'].includes(list.error.code);
  if (!active) return null;
  return <section className="facility-inspections" aria-labelledby={`${id}-heading`}>
    <header className="inspections-heading">
      <div><h2 id={`${id}-heading`}>Biên bản kiểm tra</h2>
        <p>{owner.user?.role === 'OWNER' ? 'Các biên bản đã được phê duyệt của cơ sở.' : 'Biên bản trong phạm vi bạn được phép truy cập.'}</p></div>
      <button type="button" className="inspections-button" disabled={busy || !!list.error && !retryable} onClick={list.refresh}>
        <RefreshCw size={18} strokeWidth={1.75} aria-hidden="true" />Làm mới
      </button>
    </header>
    <p role="status" className={busy ? 'inspections-state' : 'inspections-announcement'} aria-live="polite">
      {busy ? 'Đang tải biên bản kiểm tra…' : data ? `${numberFormat.format(data.meta.total)} biên bản trong phạm vi được cấp quyền.` : ''}
    </p>
    {list.error && <div role="alert" className="inspections-state"><p>{list.error.message}</p>
      {retryable && <button type="button" className="inspections-button" onClick={list.refresh}>Thử lại</button>}
    </div>}
    {!busy && data && (data.data.length ? <>
      <div className="inspections-table-wrap"><table role="table">
        <caption className="inspections-sr-only">Danh sách biên bản kiểm tra PCCC của cơ sở</caption>
        <thead role="rowgroup"><tr role="row">{['Biên bản', 'Kết quả và điểm', 'Thời gian và hạn khắc phục', 'Cán bộ'].map((heading) => <th scope="col" role="columnheader" key={heading}>{heading}</th>)}</tr></thead>
        <tbody role="rowgroup">{data.data.map((row) => <InspectionRow key={row.id} row={row} internal={internal} />)}</tbody>
      </table></div>
      <nav className="inspections-pagination" aria-label="Phân trang biên bản kiểm tra">
        <span>Trang {data.meta.page} / {data.meta.totalPages}</span>
        <div><button type="button" className="inspections-button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>
          <ChevronLeft size={18} aria-hidden="true" />Trước</button>
          <button type="button" className="inspections-button" disabled={page >= data.meta.totalPages} onClick={() => setPage((value) => value + 1)}>
            Sau<ChevronRight size={18} aria-hidden="true" /></button></div>
      </nav>
    </> : <p className="inspections-state">{owner.user?.role === 'OWNER' ? 'Cơ sở chưa có biên bản được phê duyệt.' : 'Chưa có biên bản kiểm tra trong phạm vi được cấp quyền.'}</p>)}
  </section>;
}
