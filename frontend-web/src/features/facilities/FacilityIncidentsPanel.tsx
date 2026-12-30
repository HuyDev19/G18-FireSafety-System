import { useEffect, useId, useRef, useState } from 'react';
import axios from 'axios';
import { RefreshCw } from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { isViolationSessionCurrent } from './facilityViolations.permissions';
import { useInspectionSession } from './useFacilityInspections';
import { getFacilityIncidents, incidentLabels } from './facilityIncidents.api';
import './facility-context-tabs.css';

type Result = Awaited<ReturnType<typeof getFacilityIncidents>>;
const date = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' });
const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 });
function errorMessage(error: unknown) {
  const status = axios.isAxiosError(error) ? error.response?.status : undefined;
  if (status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
  if (status === 403) return 'Bạn không có quyền xem sự cố của cơ sở này.';
  if (status === 404) return 'Không tìm thấy cơ sở hoặc dữ liệu sự cố.';
  if (status === 429) return 'Có quá nhiều yêu cầu. Vui lòng thử lại sau.';
  return 'Chưa thể tải danh sách sự cố. Vui lòng kiểm tra kết nối và thử lại.';
}
export function FacilityIncidentsPanel({ facilityId }: { facilityId: string }) {
  const owner = useInspectionSession();
  const boundary = useRef({ owner, facilityId, revision: 0 });
  if (boundary.current.owner !== owner || boundary.current.facilityId !== facilityId)
    boundary.current = { owner, facilityId, revision: boundary.current.revision + 1 };
  return <IncidentsContent key={boundary.current.revision} facilityId={facilityId} />;
}
function IncidentsContent({ facilityId }: { facilityId: string }) {
  const owner = useInspectionSession(), id = useId();
  const [page, setPage] = useState(1), [attempt, setAttempt] = useState(0);
  const [snapshot, setSnapshot] = useState<{ key: string; owner: typeof owner; data: Result | null; error: string | null; denied: boolean } | null>(null);
  const generation = useRef(0);
  const allowed = ['ADMIN', 'LEADER', 'INSPECTOR'].includes(owner.user?.role ?? '')
    && owner.user?.mustChangePassword !== true && isViolationSessionCurrent(owner);
  const key = JSON.stringify([facilityId, page, attempt]);
  useEffect(() => {
    if (!allowed) { setSnapshot(null); return; }
    const controller = new AbortController(), request = ++generation.current;
    const current = () => !controller.signal.aborted && request === generation.current && isViolationSessionCurrent(owner);
    const unsubscribe = useAuthStore.subscribe(() => { if (!isViolationSessionCurrent(owner)) {
      controller.abort(); generation.current++; setSnapshot(null);
    } });
    const timer = window.setTimeout(() => {
      void getFacilityIncidents(facilityId, page, controller.signal).then(data => {
        if (current()) setSnapshot({ key, owner, data, error: null, denied: false });
      }, (error: unknown) => {
        if (!current() || axios.isCancel(error)) return;
        const status = axios.isAxiosError(error) ? error.response?.status : undefined;
        setSnapshot({ key, owner, data: null, error: errorMessage(error), denied: [400, 401, 403, 404].includes(status ?? 0) });
      });
    }, 0);
    return () => { controller.abort(); unsubscribe(); window.clearTimeout(timer); };
  }, [allowed, facilityId, page, key, owner]);
  const current = allowed && snapshot?.key === key && snapshot.owner === owner ? snapshot : null;
  const target = current?.data ? Math.max(1, Math.min(page, current.data.meta.totalPages)) : page;
  useEffect(() => { if (target !== page) setPage(target); }, [target, page]);
  const busy = allowed && (!current || target !== page);
  const data = !busy ? current?.data : null;
  return <section className="facility-incidents facility-context-tab" aria-labelledby={id}>
    <header className="context-tab-heading"><div><h2 id={id}>Sự cố tại cơ sở</h2>
      <p>Thông tin sự cố trong phạm vi được cấp quyền.</p></div>
      {allowed && <button type="button" className="context-tab-button" disabled={busy || current?.denied} onClick={() => setAttempt(value => value + 1)}>
        <RefreshCw size={18} strokeWidth={1.75} aria-hidden="true" />Làm mới</button>}
    </header>
    {!allowed ? <p className="context-tab-state" role="status">Tài khoản hiện tại chưa được cấp quyền xem danh sách sự cố.</p>
      : busy ? <p className="context-tab-state" role="status">Đang tải danh sách sự cố…</p>
      : current?.error ? <div className="context-tab-state" role="alert"><p>{current.error}</p>
        {!current.denied && <button type="button" className="context-tab-button" onClick={() => setAttempt(value => value + 1)}>Thử lại</button>}</div>
      : data && (data.data.length ? <>
        <div className="context-tab-table-wrap"><table role="table"><caption className="facilities-sr-only">Sự cố của cơ sở đang xem</caption>
          <thead role="rowgroup"><tr role="row">{['Thời điểm và loại sự cố', 'Mô tả và xử lý', 'Ảnh hưởng'].map(label => <th role="columnheader" scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody role="rowgroup">{data.data.map(item => <tr role="row" key={item.id}>
            <th role="rowheader" scope="row"><time dateTime={item.occurredAt}>{date.format(new Date(item.occurredAt))}</time><span className="context-tab-secondary">{incidentLabels[item.incidentType]}</span></th>
            <td role="cell"><p>{item.description}</p><dl><div><dt>Nguyên nhân</dt><dd>{item.cause || 'Chưa cập nhật'}</dd></div>
              <div><dt>Xử lý</dt><dd>{item.handling || 'Chưa cập nhật'}</dd></div></dl></td>
            <td role="cell"><dl><div><dt>Thương vong</dt><dd>{item.casualties} người</dd></div>
              <div><dt>Thiệt hại ước tính</dt><dd>{money.format(item.damageEstimate)}</dd></div></dl></td>
          </tr>)}</tbody></table></div>
        <nav className="context-tab-pagination" aria-label="Phân trang sự cố"><span>Trang {data.meta.page} / {data.meta.totalPages}</span>
          <div><button type="button" className="context-tab-button" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>Trước</button>
            <button type="button" className="context-tab-button" disabled={page >= data.meta.totalPages} onClick={() => setPage(value => value + 1)}>Sau</button></div></nav>
      </> : <p className="context-tab-state" role="status">Chưa ghi nhận sự cố tại cơ sở này.</p>)}
  </section>;
}
