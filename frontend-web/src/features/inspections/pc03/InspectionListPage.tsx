import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuthStore } from '../../../stores/useAuthStore';
import { BUTTON, CARD, STATUS_COLORS } from './constants';
import { errorMessage, isOfflineError, listInspections, localDate, reportLabels, resultLabels, type RegisterQuery, type RegisterRow, type ReportStatus } from './pc03.api';
import { useReadRetry } from './useOnlineStatus';
import { CreateInspectionDialog, type FacilityChoice } from './CreateInspectionDialog';
import { InspectionListFilters } from './InspectionListFilters';

const headings = ['Cơ sở', 'Phường / Quận', 'Ngày kiểm tra', 'Cán bộ phụ trách', 'Trạng thái', 'Kết quả', 'Cập nhật cuối'];

const statuses = Object.keys(reportLabels) as ReportStatus[];

function InspectionRow({ row }: { row: RegisterRow }) {
  const navigate = useNavigate();
  const report = row.inspection;
  const status = report?.status ?? 'UNSTARTED';
  const path = '/inspections/' + row.id;
  const cells = [
    <Link to={path} onClick={e => e.stopPropagation()} className="font-semibold text-blue-800 hover:underline">{row.facility.name}<small className="block font-normal text-slate-600">{row.facility.code}</small></Link>,
    [row.facility.ward, row.facility.district].filter(Boolean).join(', '),
    localDate(row.plannedDate), row.inspector.fullName,
    <span className={'inline-flex rounded-full px-2 py-1 text-xs font-semibold ' + STATUS_COLORS[status]}>{reportLabels[status]}</span>,
    report ? <>{resultLabels[report.result]}<small className="block">{report.score}/100</small></> : '',
    <>{localDate(report?.updatedAt ?? row.updatedAt, true)}<small className="block text-slate-600">{row.lastEditedByName ?? '—'}</small></>,
  ];
  return <tr onClick={() => navigate(path)} className="mb-3 block cursor-pointer rounded-lg border bg-white p-3 hover:bg-slate-50 md:table-row md:border-x-0 md:border-t-0">
    {cells.map((cell, i) => <td key={headings[i]} className="flex items-baseline justify-between gap-3 py-1 md:table-cell md:px-3 md:py-3 md:align-top">
      <span className="shrink-0 text-xs text-slate-600 md:hidden">{headings[i]}</span><span className="text-right md:text-left">{cell}</span>
    </td>)}
  </tr>;
}

export function InspectionListPage() {
  const user = useAuthStore(s => s.user);
  const location = useLocation();
  const newFacility = location.state?.newFacility as FacilityChoice | undefined;
  const [creating, setCreating] = useState(Boolean(newFacility));
  // Trạng thái nằm trên URL để Dashboard mở thẳng danh sách đã lọc và nút Back của trình duyệt giữ bộ lọc.
  const [params, setParams] = useSearchParams();
  const status = statuses.find(value => value === params.get('status')) ?? '';
  const [filters, setFilters] = useState<Omit<RegisterQuery, 'status'>>({ search: '', fromDate: '', toDate: '' });
  const [page, setPage] = useState(1);
  const { attempt, retry } = useReadRetry();
  const [result, setResult] = useState<Awaited<ReturnType<typeof listInspections>> | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setResult(null); setError('');
    const timer = window.setTimeout(() => {
      listInspections(page, { ...filters, status }, controller.signal).then(r => { if (!controller.signal.aborted) setResult(r); })
        .catch(e => {
          if (!controller.signal.aborted) setError(isOfflineError(e) ? 'Mất kết nối mạng. Danh sách cần có mạng để tải.' : errorMessage(e));
        });
    }, 150);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [page, filters, status, attempt, user?.id]);
  function changeQuery({ status: next, ...rest }: RegisterQuery) {
    setFilters(rest);
    setPage(1);
    if (next !== status) setParams(next ? { status: next } : {}, { replace: true });
  }
  return <main className="mx-auto max-w-screen-2xl space-y-5 p-4 text-sm text-slate-900 md:p-6">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold">Biên bản kiểm tra an toàn PCCC (Mẫu PC03)</h1>
      {(user?.role === 'ADMIN' || user?.role === 'INSPECTOR') && <button className={BUTTON + ' bg-blue-800 text-white'} onClick={() => setCreating(true)}>+ Tạo biên bản mới</button>}
    </header>
    <div className={CARD}><InspectionListFilters value={{ ...filters, status }} set={changeQuery} leader={user?.role === 'LEADER'} /></div>
    {error ? <section role="alert">{error} <button className={BUTTON} onClick={retry}>Thử lại</button></section> :
      !result ? <p role="status">Đang tải danh sách biên bản…</p> :
      result.data.length === 0 ? <p className={CARD}>Chưa có biên bản nào</p> :
      <div className="md:overflow-x-auto md:rounded-lg md:border md:bg-white">
        <table aria-label="Danh sách biên bản PC03" className="block w-full text-left md:table">
          <thead className="hidden bg-slate-100 md:table-header-group"><tr>{headings.map(h => <th scope="col" className="px-3 py-3" key={h}>{h}</th>)}</tr></thead>
          <tbody className="block md:table-row-group">{result.data.map(row => <InspectionRow key={row.id} row={row} />)}</tbody>
        </table>
      </div>}
    {result && result.meta.totalPages > 1 && <nav aria-label="Phân trang" className="flex items-center justify-end gap-3">
      <button className={BUTTON} disabled={page === 1} onClick={() => setPage(page - 1)}>Trước</button>
      <span>Trang {page} / {result.meta.totalPages}</span>
      <button className={BUTTON} disabled={page >= result.meta.totalPages} onClick={() => setPage(page + 1)}>Sau</button>
    </nav>}
    {creating && user && (user.role === 'ADMIN' || user.role === 'INSPECTOR') && <CreateInspectionDialog user={user} initial={newFacility} close={() => setCreating(false)} />}
  </main>;
}
