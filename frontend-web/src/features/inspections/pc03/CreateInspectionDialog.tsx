import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getFacilities } from '../../facilities/facilities.api';
import type { UserProfile } from '../../../types/pccc.types';
import { BUTTON, INPUT } from './constants';
import { createSchedule, errorMessage, listAssignees } from './pc03.api';

export type FacilityChoice = { id: string; code: string; name: string };

export function CreateInspectionDialog({ user, initial, close }: { user: UserProfile; initial?: FacilityChoice; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const lock = useRef(false);
  const navigate = useNavigate();
  const [search, setSearch] = useState(initial?.code ?? '');
  const [facilities, setFacilities] = useState<FacilityChoice[]>(initial ? [initial] : []);
  const [facilityId, setFacilityId] = useState(initial?.id ?? '');
  const [people, setPeople] = useState([{ id: user.id, fullName: user.fullName }]);
  const [assignee, setAssignee] = useState(user.id);
  const [date, setDate] = useState('');
  const [type, setType] = useState('PERIODIC');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchError, setSearchError] = useState('');
  useEffect(() => { const d = dialog.current; d?.showModal(); return () => d?.close(); }, []);
  useEffect(() => {
    if (user.role !== 'ADMIN') return;
    const c = new AbortController();
    listAssignees(c.signal).then(rows => {
      if (c.signal.aborted) return;
      setPeople(rows);
      setAssignee(rows.some(p => p.id === user.id) ? user.id : rows[0]?.id ?? '');
    })
      .catch(e => { if (!c.signal.aborted) setError(errorMessage(e)); });
    return () => c.abort();
  }, [user.role, user.id]);
  useEffect(() => {
    const c = new AbortController(); setLoading(true); setSearchError('');
    const t = window.setTimeout(() => {
      getFacilities({ search, limit: 20 }, c.signal).then(r => { if (!c.signal.aborted) setFacilities(r.data); })
        .catch(e => { if (!c.signal.aborted) { setSearchError(errorMessage(e)); setFacilities([]); } })
        .finally(() => { if (!c.signal.aborted) setLoading(false); });
    }, 150);
    return () => { clearTimeout(t); c.abort(); };
  }, [search]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (lock.current || !facilityId) return;
    lock.current = true; setBusy(true); setError('');
    try {
      const row = await createSchedule({ facilityId, inspectorId: assignee, plannedDate: date + 'T08:30:00+07:00', inspectionType: type });
      navigate('/inspections/' + row.id);
    } catch (e) { setError(errorMessage(e)); }
    finally { lock.current = false; setBusy(false); }
  }

  return <dialog ref={dialog} aria-labelledby="pc03-create" onCancel={e => { e.preventDefault(); if (!busy) close(); }}
    className="w-[min(94vw,32rem)] rounded-xl border p-5 shadow-xl backdrop:bg-slate-900/40">
    <h2 id="pc03-create" className="mb-4 text-xl font-semibold">Tạo biên bản mới</h2>
    <form onSubmit={submit}><fieldset disabled={busy} className="space-y-3">
      <label className="block">Tìm cơ sở<input type="search" className={INPUT} value={search} placeholder="Tên hoặc mã cơ sở"
        onChange={e => { setSearch(e.target.value); setFacilityId(''); }} /></label>
      <label className="block">Cơ sở kiểm tra<select required className={INPUT} value={facilityId} onChange={e => setFacilityId(e.target.value)}>
        <option value="">{loading ? 'Đang tải cơ sở…' : 'Chọn cơ sở'}</option>
        {facilities.map(f => <option key={f.id} value={f.id}>{f.code} · {f.name}</option>)}
      </select></label>
      {searchError && <p role="alert">{searchError}</p>}
      {!loading && !facilities.length && !searchError && <p>Không tìm thấy cơ sở.</p>}
      <Link to="/facilities/new" className="inline-block text-blue-700 underline">Thêm cơ sở mới</Link>
      <label className="block">Ngày kiểm tra<input required type="date" className={INPUT} value={date} onChange={e => setDate(e.target.value)} /></label>
      <label className="block">Cán bộ phụ trách<select required className={INPUT} disabled={user.role === 'INSPECTOR'} value={assignee} onChange={e => setAssignee(e.target.value)}>
        {people.map(p => <option key={p.id} value={p.id}>{p.fullName}</option>)}
      </select></label>
      <label className="block">Loại kiểm tra<select className={INPUT} value={type} onChange={e => setType(e.target.value)}>
        <option value="PERIODIC">Định kỳ</option><option value="SURPRISE">Đột xuất</option><option value="REINSPECTION">Tái kiểm tra</option>
      </select></label>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <div className="flex justify-end gap-2"><button type="button" className={BUTTON} onClick={close}>Hủy</button>
        <button className={BUTTON + ' bg-blue-800 text-white'} disabled={!facilityId || loading || busy}>{busy ? 'Đang tạo…' : 'Tạo và mở biên bản'}</button></div>
    </fieldset></form>
  </dialog>;
}
