import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiClient } from '../../services/apiClient';
import type { ApiResponse } from '../../types/pccc.types';
import { BUTTON, CARD, INPUT } from '../inspections/pc03/constants';
import { errorMessage } from '../inspections/pc03/pc03.api';
import { getFacilityTypes } from './facilities.api';

const fields = [
  ['name', 'Tên cơ sở'], ['address', 'Địa chỉ'], ['ward', 'Phường / Xã'], ['district', 'Quận / Huyện'],
  ['ownerName', 'Tên chủ cơ sở'], ['ownerPhone', 'Số điện thoại chủ cơ sở'],
] as const;
const numbers = [
  ['areaM2', 'Diện tích sàn (m²)', 1, undefined, 'any'], ['floors', 'Số tầng', 1, undefined, '1'],
  ['latitude', 'Vĩ độ', -90, 90, 'any'], ['longitude', 'Kinh độ', -180, 180, 'any'],
] as const;

export function CreateFacilityPage() {
  const navigate = useNavigate();
  const [types, setTypes] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const lock = useRef(false);
  useEffect(() => {
    const c = new AbortController();
    setError('');
    getFacilityTypes(c.signal).then(r => { if (!c.signal.aborted) setTypes(r.data); })
      .catch(e => { if (!c.signal.aborted) setError(errorMessage(e)); });
    return () => c.abort();
  }, [attempt]);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (lock.current) return;
    lock.current = true; setBusy(true); setError('');
    const data = new FormData(e.currentTarget);
    const body = {
      ...Object.fromEntries(fields.map(([name]) => [name, String(data.get(name)).trim()])),
      ...Object.fromEntries(numbers.map(([name]) => [name, Number(data.get(name))])),
      facilityTypeId: data.get('facilityTypeId'),
    };
    try {
      const result = await apiClient.post<unknown, ApiResponse<{ id: string; name: string; code: string }>>('/facilities', body);
      const { id, name, code } = result.data;
      navigate('/inspections', { replace: true, state: { newFacility: { id, name, code } } });
    } catch (err) { setError(errorMessage(err)); }
    finally { lock.current = false; setBusy(false); }
  }
  return <main className="mx-auto max-w-2xl space-y-4 p-6">
    <Link to="/inspections" className="text-blue-700 underline">← Quay lại danh sách biên bản</Link>
    <h1 className="text-xl font-semibold">Thêm cơ sở mới</h1>
    <form className={CARD} onSubmit={submit}><fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
      {fields.map(([key, label]) => <label key={key}>{label}<input required name={key} type={key === 'ownerPhone' ? 'tel' : 'text'} className={INPUT} /></label>)}
      <label className="sm:col-span-2">Loại hình cơ sở<select required name="facilityTypeId" defaultValue="" className={INPUT}>
        <option value="">Chọn loại hình</option>{types.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select></label>
      {numbers.map(([key, label, min, max, step]) => <label key={key}>{label}<input required name={key} type="number" min={min} max={max} step={step} className={INPUT} /></label>)}
      {error && <p role="alert" className="sm:col-span-2">{error} {!types.length &&
        <button type="button" className="underline" onClick={() => setAttempt(n => n + 1)}>Thử lại</button>}</p>}
      <button disabled={!types.length || busy} className={BUTTON + ' bg-blue-800 text-white'}>{busy ? 'Đang tạo…' : 'Tạo cơ sở'}</button>
    </fieldset></form>
  </main>;
}
