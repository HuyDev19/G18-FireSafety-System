import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import type { RoleCode } from '../../../types/pccc.types';
import { dateText, field, LoadStatus, Pagination } from './Controls';
import { FacilityPicker } from './FacilityPicker';
import { ViolationDetailDialog } from './ViolationDetailDialog';
import { getViolations, member } from './violations.api';
import { getOverdueDays, officerRoles, severityLabels, statusLabels } from './violations.types';
import type { FacilityChoice } from './violations.types';
import { useRemote } from './useRemote';

const statusColors = { OPEN: 'bg-blue-100 text-blue-900', FIXING: 'bg-amber-100 text-amber-900',
  RESOLVED: 'bg-emerald-100 text-emerald-900', OVERDUE: 'bg-red-100 text-red-900' };
const severityColors = { MINOR: 'bg-slate-100 text-slate-800', MAJOR: 'bg-orange-100 text-orange-900', CRITICAL: 'bg-red-100 text-red-900' };
const pill = 'inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ';

export function ViolationsTab({ role }: { role: RoleCode }) {
  const [facility, setFacility] = useState<FacilityChoice | null>(null);
  // Trạng thái nằm trên URL để Dashboard mở thẳng danh sách đã lọc.
  const [params, setParams] = useSearchParams();
  const requested = params.get('status');
  const status = member(requested, statusLabels) ? requested : '';
  const [severity, setSeverity] = useState('');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string>();
  const load = useCallback((signal: AbortSignal) =>
    getViolations({ status, severity, facilityId: facility?.id, page }, signal), [status, severity, facility, page]);
  function changeStatus(next: string) {
    setParams(next ? { status: next } : {}, { replace: true });
    setPage(1);
  }
  const list = useRemote(load, officerRoles.includes(role));
  const totalPages = list.value?.meta.totalPages;
  useEffect(() => {
    if (totalPages !== undefined && page > Math.max(1, totalPages)) setPage(Math.max(1, totalPages));
  }, [page, totalPages]);
  return <section aria-label="Danh sách vi phạm PCCC" className="space-y-4">
    <button type="button" aria-pressed={status === 'FIXING'} className="rounded border border-blue-200 px-3 py-2 text-sm font-semibold text-blue-900"
      onClick={() => changeStatus(status === 'FIXING' ? '' : 'FIXING')}>Chờ nghiệm thu</button>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr]">
      <FacilityPicker selected={facility} onChange={value => { setFacility(value); setPage(1); }} />
      <div><label htmlFor="violation-status" className="text-sm font-medium">Trạng thái</label><select id="violation-status" className={field} value={status}
        onChange={e => changeStatus(e.target.value)}><option value="">Tất cả trạng thái</option>
        {Object.entries(statusLabels).map(([key, value]) => <option key={key} value={key}>{value}</option>)}</select></div>
      <div><label htmlFor="violation-severity" className="text-sm font-medium">Mức độ</label><select id="violation-severity" className={field} value={severity}
        onChange={e => { setSeverity(e.target.value); setPage(1); }}><option value="">Tất cả mức độ</option>
        {Object.entries(severityLabels).map(([key, value]) => <option key={key} value={key}>{value}</option>)}</select></div>
    </div>
    <LoadStatus loading={list.loading && !list.value} error={list.error} retry={list.refresh} />
    {list.value && <>
      {list.value.data.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <caption className="sr-only">Danh sách vi phạm PCCC</caption>
        <thead className="border-y bg-slate-50 text-slate-600 max-sm:sr-only"><tr>{['Cơ sở', 'Nội dung vi phạm', 'Mức độ', 'Hạn khắc phục', 'Trạng thái'].map(label =>
          <th key={label} scope="col" className="px-3 py-3">{label}</th>)}</tr></thead>
        <tbody>{list.value.data.map(item => {
          const overdue = item.status === 'OVERDUE';
          const overdueDays = overdue ? getOverdueDays(item.deadline) : 0;
          return <tr key={item.id} className={
            'border-b align-top max-sm:grid max-sm:grid-cols-2 max-sm:py-2 max-sm:[&>td]:p-1 ' +
            (overdue ? 'border-l-4 border-l-red-600 bg-red-50/60 hover:bg-red-50' : 'hover:bg-slate-50/70')
          }>
            <td className="col-span-2 min-w-40 px-3 py-3"><strong>{item.facility.name}</strong><br /><span className="text-slate-600">{item.facility.code}</span></td>
            <td className="col-span-2 min-w-48 px-3 py-3"><button type="button" className="text-left font-semibold text-blue-800 underline"
              onClick={() => setSelectedId(item.id)}>{item.description}</button></td>
            <td className="px-3 py-3"><span className={pill + severityColors[item.severity]}>{severityLabels[item.severity]}</span></td>
            <td className="col-span-2 px-3 py-3 max-sm:order-last">
              <span className="sm:hidden">Hạn khắc phục · </span>
              <span className={overdue ? 'font-medium text-red-900' : undefined}>{dateText(item.deadline)}</span>
              {overdue && <span className="mt-1 flex items-center gap-1 text-xs font-semibold text-red-800">
                <AlertTriangle aria-hidden="true" size={13} />Quá hạn {overdueDays} ngày
              </span>}
            </td>
            <td className="px-3 py-3"><span className={pill + statusColors[item.status] + ' inline-flex items-center gap-1'}>
              {overdue && <AlertTriangle aria-hidden="true" size={12} />}
              {statusLabels[item.status]}
            </span></td>
          </tr>;
        })}</tbody></table></div> : <p role="status" className="py-6 text-center text-slate-600">Không có vi phạm phù hợp.</p>}
      <Pagination meta={list.value.meta} onPage={setPage} />
    </>}
    {selectedId && <ViolationDetailDialog key={selectedId} id={selectedId} role={role} onChange={list.refresh} onClose={() => setSelectedId(undefined)} />}
  </section>;
}
