import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { button, field, Modal, primary } from './Controls';
import { FacilityPicker } from './FacilityPicker';
import { createIncident } from './incidents.api';
import { errorText, member } from './violations.api';
import { incidentLabels } from './violations.types';
import type { FacilityChoice, RiskChange } from './violations.types';

function localMinute() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
export function IncidentDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (risk: RiskChange | null) => void }) {
  const [facility, setFacility] = useState<FacilityChoice | null>(null);
  const [occurred, setOccurred] = useState(localMinute);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const locked = useRef(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (locked.current) return;
    const form = new FormData(e.currentTarget);
    const read = (key: string) => String(form.get(key) ?? '').trim();
    const type = read('incidentType');
    const description = read('description');
    const time = new Date(occurred).getTime();
    const casualties = Number(read('casualties'));
    const damageEstimate = Number(read('damageEstimate'));
    const cause = read('cause');
    const handling = read('handling');
    if (!facility) return setError('Vui lòng tìm và chọn cơ sở xảy ra sự cố.');
    if (!member(type, incidentLabels)) return setError('Vui lòng chọn loại sự cố.');
    if (!description || description.length > 2000) return setError('Vui lòng nhập mô tả sự cố, tối đa 2.000 ký tự.');
    if (!Number.isFinite(time) || time > Date.now()) return setError('Thời điểm xảy ra sự cố phải hợp lệ và không ở tương lai.');
    if (!Number.isInteger(casualties) || casualties < 0) return setError('Số người thương vong phải là số nguyên không âm.');
    if (!Number.isFinite(damageEstimate) || damageEstimate < 0) return setError('Ước tính thiệt hại phải là số không âm.');
    if (cause.length > 1000 || handling.length > 1000) return setError('Nguyên nhân và biện pháp xử lý tối đa 1.000 ký tự mỗi mục.');
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      const risk = await createIncident({ facilityId: facility.id, incidentType: type, occurredAt: new Date(time).toISOString(),
        description, casualties, damageEstimate, cause: cause || undefined, handling: handling || undefined });
      onCreated(risk);
    } catch (err) { setError(errorText(err)); }
    finally { locked.current = false; setBusy(false); }
  }
  return <Modal title="Ghi nhận sự cố" onClose={onClose} busy={busy}>
    <form onSubmit={submit}><fieldset disabled={busy} className="space-y-4 text-sm font-medium">
      <FacilityPicker selected={facility} onChange={setFacility} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label>Loại sự cố<select name="incidentType" required defaultValue="" className={field}>
          <option value="" disabled>Chọn loại sự cố</option>
          {Object.entries(incidentLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label>Thời điểm xảy ra<input type="datetime-local" value={occurred} required max={localMinute()}
          onChange={e => setOccurred(e.target.value)} className={field} /></label>
      </div>
      <label className="block">Mô tả sự cố (bắt buộc)<textarea name="description" maxLength={2000} required rows={3} className={field} /></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>Số người thương vong<input name="casualties" type="number" min="0" step="1" defaultValue="0" className={field} /></label>
        <label>Ước tính thiệt hại (đồng)<input name="damageEstimate" type="number" min="0" step="any" defaultValue="0" className={field} /></label>
      </div>
      <label className="block">Nguyên nhân sơ bộ<textarea name="cause" maxLength={1000} className={field} /></label>
      <label className="block">Biện pháp xử lý ban đầu<textarea name="handling" maxLength={1000} className={field} /></label>
      {error && <p role="alert" className="text-red-800">{error}</p>}
      <div className="flex gap-2"><button type="submit" className={primary}>{busy ? 'Đang ghi nhận…' : 'Lưu sự cố'}</button>
        <button type="button" className={button} onClick={onClose}>Hủy</button></div>
    </fieldset></form>
  </Modal>;
}
