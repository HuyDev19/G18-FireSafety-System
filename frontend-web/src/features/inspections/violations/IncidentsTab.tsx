import { useCallback, useState } from 'react';
import { Plus } from 'lucide-react';
import type { RoleCode } from '../../../types/pccc.types';
import { dateText, field, LoadStatus, Pagination, primary } from './Controls';
import { IncidentDialog } from './IncidentDialog';
import { RiskChangeNotice } from './RiskChangeNotice';
import { getIncidents } from './incidents.api';
import { useRemote } from './useRemote';
import { incidentCreatorRoles, incidentLabels } from './violations.types';
import type { RiskChange } from './violations.types';

export function IncidentsTab({ role }: { role: RoleCode }) {
  const [type, setType] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [risk, setRisk] = useState<RiskChange | null>();
  const invalidRange = !!(from && to && from > to);
  const load = useCallback(async (signal: AbortSignal) => {
    if (invalidRange) return null;
    return getIncidents(page, type, from, to, signal);
  }, [page, type, from, to, invalidRange]);
  const list = useRemote(load);
  const canCreate = incidentCreatorRoles.includes(role);
  return <section className="space-y-4" aria-label="Danh sách sự cố cháy nổ">
    {risk !== undefined && <RiskChangeNotice risk={risk} message="Đã ghi nhận sự cố." />}
    <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <label className="text-sm font-medium">Loại sự cố<select value={type} className={field} onChange={e => { setType(e.target.value); setPage(1); }}>
        <option value="">Tất cả loại sự cố</option>
        {Object.entries(incidentLabels).map(([key, value]) => <option key={key} value={key}>{value}</option>)}</select></label>
      <label className="text-sm font-medium">Từ ngày<input type="date" value={from} max={to || undefined} className={field}
        onChange={e => { setFrom(e.target.value); setPage(1); }} /></label>
      <label className="text-sm font-medium">Đến ngày<input type="date" value={to} min={from || undefined} className={field}
        onChange={e => { setTo(e.target.value); setPage(1); }} /></label>
      {canCreate && <button type="button" className={primary} onClick={() => setCreating(true)}><Plus aria-hidden="true" size={16} />Ghi nhận sự cố</button>}
    </div>
    {invalidRange ? <p role="alert" className="text-red-800">Ngày kết thúc phải từ ngày bắt đầu trở đi.</p>
      : <LoadStatus loading={list.loading && !list.value} error={list.error} retry={list.refresh} />}
    {list.value && <>
      {list.value.data.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm"><caption className="sr-only">Danh sách sự cố cháy nổ</caption>
        <thead className="border-y bg-slate-50 text-slate-600 max-sm:sr-only"><tr>{['Thời điểm', 'Cơ sở', 'Loại sự cố', 'Mô tả', 'Thương vong', 'Thiệt hại ước tính'].map(label =>
          <th key={label} scope="col" className="px-3 py-3">{label}</th>)}</tr></thead>
        <tbody>{list.value.data.map(item => <tr key={item.id} className="border-b align-top max-sm:grid max-sm:grid-cols-2 max-sm:py-2 max-sm:[&>td]:p-1">
          <td className="px-3 py-3">{dateText(item.occurredAt)}</td>
          <td className="col-span-2 min-w-40 px-3 py-3 max-sm:order-first"><strong>{item.facility.name}</strong><br />{item.facility.code}</td>
          <td className="px-3 py-3">{incidentLabels[item.incidentType]}</td><td className="col-span-2 min-w-48 break-words px-3 py-3">{item.description}</td>
          <td className="px-3 py-3"><span className="sm:hidden">Thương vong · </span>{item.casualties} người</td>
          <td className="px-3 py-3"><span className="sm:hidden">Thiệt hại · </span>{item.damageEstimate.toLocaleString('vi-VN')} ₫</td>
        </tr>)}</tbody></table></div> : <p role="status" className="py-6 text-center text-slate-600">Không có sự cố phù hợp.</p>}
      <Pagination meta={list.value.meta} onPage={setPage} />
    </>}
    {creating && canCreate && <IncidentDialog onClose={() => setCreating(false)} onCreated={change => {
      setRisk(change); setCreating(false); setPage(1); list.refresh();
    }} />}
  </section>;
}
