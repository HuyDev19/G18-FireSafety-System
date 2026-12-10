import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { RoleCode } from '../../../types/pccc.types';
import { BUTTON, DETAIL_CARD, FIELD_INPUT, FIELD_LABEL, STATUS_COLORS } from './constants';
import { AuditTimeline } from './AuditTimeline';
import { ConnectionBanner } from './ConnectionBanner';
import { reportCriteria } from './checklist';
import { draftFromInspection, draftPayload, EMPTY_ITEM, withFacility, type Draft } from './draft';
import { InspectionChecklist } from './InspectionChecklist';
import { InspectionReview } from './InspectionReview';
import { ReportFields } from './ReportFields';
import { errorMessage, getCriteria, getReport, isOfflineError, missingEndpoint, recordPrint, reportLabels, reviseInspection, reviewReport, saveReport, submitReport, type Decision, type Inspection, type RiskChange } from './pc03.api';
import { storeCache, type CachedInspection } from './pc03Cache';
import { useOnlineStatus } from './useOnlineStatus';
import { normalizePdfHash } from './verification';

type Props = { initial: CachedInspection; storageKey: string; role: RoleCode; usingCache: boolean };

export function InspectionForm({ initial, storageKey, role, usingCache }: Props) {
  const navigate = useNavigate();
  const [reason, setReason] = useState('');
  const [auditRefresh, setAuditRefresh] = useState(0);
  const [context, setContext] = useState(initial.context);
  const { schedule, report } = context;
  const editable = (role === 'ADMIN' || role === 'INSPECTOR')
    && schedule.status !== 'COMPLETED' && schedule.status !== 'CANCELLED'
    && (!report || report.status === 'DRAFT' || report.status === 'REJECTED');
  const [draft, setDraft] = useState(() => initial.pending && editable
    ? { ...withFacility(initial.pending, schedule.facility), startedAt: draftFromInspection(schedule, report).startedAt }
    : draftFromInspection(schedule, report));
  const [pending, setPending] = useState(Boolean(initial.pending && editable));
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [message, setMessage] = useState('');
  const online = useOnlineStatus();
  const [networkFailed, setNetworkFailed] = useState(usingCache);
  const offline = !online || networkFailed;
  const [wasOffline, setWasOffline] = useState(offline);
  const [storageOk, setStorageOk] = useState(true);
  const [risk, setRisk] = useState<RiskChange | null>(null);
  const [copies, setCopies] = useState(draft.copyCount || '3');
  const criteria = editable ? context.criteria : reportCriteria(context.criteria, report);
  const hash = report?.status === 'APPROVED' ? normalizePdfHash(report.pdfHash) : null;

  useEffect(() => {
    const reconnect = () => setNetworkFailed(false);
    window.addEventListener('online', reconnect);
    return () => window.removeEventListener('online', reconnect);
  }, []);

  useEffect(() => {
    if (!usingCache || !networkFailed || !online) return;
    // Khi chỉ API ngừng chạy, trình duyệt không phát sự kiện online lúc API hoạt động lại.
    const controller = new AbortController();
    let delay = 3000;
    let timer = window.setTimeout(checkConnection, delay);
    async function checkConnection() {
      try {
        await getCriteria(controller.signal);
        if (!controller.signal.aborted) setNetworkFailed(false);
      } catch {
        if (controller.signal.aborted) return;
        delay = Math.min(delay * 2, 30000);
        timer = window.setTimeout(checkConnection, delay);
      }
    }
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [usingCache, networkFailed, online]);

  useEffect(() => {
    if (offline) setWasOffline(true);
    else if (!pending) setWasOffline(false);
  }, [offline, pending]);

  useEffect(() => {
    setStorageOk(storeCache(storageKey, context, pending ? draft : null));
  }, [context, draft, pending, storageKey]);

  function change(value: Partial<Draft>) {
    setDraft(current => ({ ...current, ...value, updatedAt: new Date().toISOString() }));
    setPending(true);
    setMessage('');
  }

  async function run(action: () => Promise<void | 'offline'>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage('');
    try {
      const result = await action();
      setNetworkFailed(result === 'offline');
    } catch (error) {
      if (isOfflineError(error)) setNetworkFailed(true);
      setMessage(errorMessage(error));
    }
    finally { lock.current = false; setBusy(false); }
  }

  function receive(updated: Inspection) {
    setContext(current => ({ ...current, report: updated }));
    setDraft(draftFromInspection(schedule, updated));
    setPending(false);
  }

  async function persist(submit: boolean) {
    if (!editable) return;
    const payload = draftPayload(draft, criteria);
    if (submit) {
      if (!payload.attendees.length) throw new Error('Hãy nhập tên ít nhất một người trong đoàn kiểm tra.');
      const missing = criteria.find(c => c.isMandatory && !draft.items[c.id]?.result);
      if (missing) throw new Error('Còn tiêu chí bắt buộc chưa đánh giá: ' + missing.content);
      if (payload.items.some(i => i.result === 'FAIL') && (!payload.remediationDeadline || Date.parse(payload.remediationDeadline) <= Date.now())) {
        throw new Error('Hãy chọn hạn khắc phục trong tương lai cho tiêu chí không đạt.');
      }
    }
    const localNotes = Object.values(draft.items).some(i => !i.result && i.note.trim());
    if (submit && localNotes) {
      throw new Error('Hãy chọn kết quả cho tiêu chí có ghi chú trước khi nộp.');
    }
    if (draft.attendees.some(p => p.title.trim() && !p.name.trim())) {
      throw new Error('Hãy nhập họ tên của thành viên đoàn đã có chức vụ.');
    }
    if (!payload.items.length && report?.items.length) throw new Error('API yêu cầu giữ ít nhất một kết quả khi thay thế checklist đã lưu.');
    if ((report?.finishedAt && !payload.finishedAt) || (report?.remediationDeadline && !payload.remediationDeadline)) {
      throw new Error('API hiện hỗ trợ thay đổi ngày đã lưu. Hãy chọn ngày thay thế.');
    }
    // Recheck the server revision before replaying an offline draft or retrying a lost response.
    const latest = await getReport(schedule.id);
    if (latest?.updatedAt !== report?.updatedAt) {
      if (latest?.status === 'SUBMITTED' || latest?.status === 'APPROVED') receive(latest);
      else setContext(current => ({ ...current, report: latest }));
      throw new Error('Biên bản trên máy chủ đã thay đổi. Hãy kiểm tra lại trước khi tiếp tục.');
    }
    if (pending || !report || !submit) {
      const saved = await saveReport(schedule.id, payload);
      if (localNotes) {
        setContext(current => ({ ...current, report: saved }));
        setDraft(current => ({ ...current, startedAt: draftFromInspection(schedule, saved).startedAt }));
        setPending(true);
      } else receive(saved);
    }
    if (submit) {
      receive(await submitReport(schedule.id));
      setMessage('Đã nộp biên bản để lãnh đạo duyệt.');
    } else setMessage(localNotes ? 'Đã lưu nháp lên máy chủ. Ghi chú chưa chọn kết quả được giữ trên thiết bị.' : 'Đã lưu nháp lên máy chủ.');
  }

  async function review(decision: Decision, note: string) {
    if (!report || report.status !== 'SUBMITTED' || (role !== 'ADMIN' && role !== 'LEADER') || (decision === 'REJECTED' && !note.trim())) return;
    const result = await reviewReport(report.id, decision, note);
    receive(result.inspection);
    setRisk(result.risk);
    setMessage(decision === 'APPROVED' ? 'Đã duyệt biên bản PC03.' : 'Đã trả biên bản cho cán bộ kiểm tra.');
  }

  async function print(): Promise<void | 'offline'> {
    if (!Number.isSafeInteger(Number(copies)) || Number(copies) < 1) throw new Error('Số bản in phải là số nguyên dương.');
    const { openPc03PrintPreview } = await import('./printPc03');
    await openPc03PrintPreview({ ...draft, copyCount: copies }, criteria, hash);
    if (report) {
      try { await recordPrint(report.id); setAuditRefresh(n => n + 1); }
      catch (e) {
        setMessage('Đã mở bản in. ' + (missingEndpoint(e) ? 'API hiện tại chưa hỗ trợ ghi nhật ký in.' : errorMessage(e)));
        if (isOfflineError(e)) return 'offline';
      }
    }
  }

  async function revise() {
    if (!report || report.status !== 'APPROVED' || !reason.trim()) return;
    try {
      const version = await reviseInspection(report.id, reason.trim());
      navigate('/inspections/' + version.scheduleId);
    } catch (e) {
      if (missingEndpoint(e)) throw new Error('API hiện tại chưa hỗ trợ tạo phiên bản chỉnh sửa.');
      throw e;
    }
  }

  const status = report?.status ?? 'UNSTARTED';
  return <main className="min-w-0 space-y-5 text-slate-900">
    <ConnectionBanner online={online} networkFailed={networkFailed} usingCache={usingCache && context === initial.context}
      pending={wasOffline && pending} onSync={editable ? () => run(() => persist(false)) : undefined} busy={busy} />
    <header className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
      <h1 className="break-words text-2xl font-bold tracking-tight sm:text-3xl">Biên bản kiểm tra an toàn PCCC (Mẫu PC03)</h1>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs font-medium text-slate-700">{schedule.facility.code}</span>
        <p className="min-w-0 break-words text-lg font-bold sm:text-xl">{schedule.facility.name}</p>
        <span role="status" className={'rounded-full px-3 py-1 text-sm font-semibold ' + STATUS_COLORS[status]}>{reportLabels[status]}</span>
        {offline && <span className="rounded-full bg-orange-100 px-2.5 py-1 text-sm font-semibold text-orange-900">Mất mạng</span>}
        {pending && <span className="rounded-full bg-blue-100 px-2.5 py-1 text-sm font-semibold text-blue-900">Chưa đồng bộ</span>}
      </div>
      {report?.status === 'REJECTED' && <p className="break-words text-red-800">Lý do trả lại: {report.reviewNote}</p>}
      {(editable || report) && <div className="flex flex-wrap items-end gap-3 border-t border-slate-200 pt-4 sm:justify-end">
        <label className={FIELD_LABEL}>Số bản
          <input className="mt-1.5 block min-h-12 w-20 rounded-lg border border-slate-300 px-3 py-3 text-base shadow-sm focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-200"
            type="number" min="1" value={copies} onChange={e => setCopies(e.target.value)} />
        </label>
        <button type="button" disabled={busy} onClick={() => run(print)}
          className="inline-flex min-h-12 max-w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-5 py-3 text-base font-semibold text-white shadow-md hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 disabled:opacity-50">
          <svg aria-hidden="true" className="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
            <path d="M6 9V3h12v6M6 17H3v-7a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v7h-3" /><path d="M6 14h12v7H6zM17 12h1" />
          </svg>
          In / Xuất PDF PC03
        </button>
      </div>}
    </header>
    {(!editable && !report) ? <p>Lịch kiểm tra này chưa có biên bản để xem.</p> : <>
      <fieldset disabled={!editable || busy} className="min-w-0 space-y-5">
        <ReportFields draft={draft} change={change}>
          <InspectionChecklist criteria={criteria} items={draft.items} update={(id, patch) => change({
            items: { ...draft.items, [id]: { ...(draft.items[id] ?? EMPTY_ITEM), ...patch } },
          })} />
        </ReportFields>
      </fieldset>
      {editable && <div className="flex flex-wrap gap-2">
        <button className={BUTTON} disabled={busy} onClick={() => run(() => persist(false))}>Lưu nháp</button>
        <button className={BUTTON + ' bg-blue-700 text-white'} disabled={busy} onClick={() => run(() => persist(true))}>Nộp biên bản</button>
        {pending && <button className={BUTTON} disabled={busy} onClick={() => {
          if (!window.confirm('Bỏ các thay đổi trên thiết bị và khôi phục bản trên máy chủ?')) return;
          setDraft(draftFromInspection(schedule, report)); setPending(false); setMessage('');
        }}>Bỏ thay đổi cục bộ</button>}
      </div>}
      {report?.status === 'SUBMITTED' && (role === 'ADMIN' || role === 'LEADER') &&
        <InspectionReview report={report} busy={busy} review={(decision, note) => run(() => review(decision, note))} />}
    </>}
    <div aria-live="polite">
      {!storageOk && <p role="alert">Không thể lưu dự phòng trên thiết bị này.</p>}
      {pending && storageOk && <p>Thay đổi đã lưu trên thiết bị, đang chờ đồng bộ.</p>}
      {message && <p>{message}</p>}
      {risk && <p>Điểm rủi ro: {risk.scoreBefore} → {risk.scoreAfter} ({risk.riskLevel})</p>}
    </div>
    {report?.status === 'APPROVED' && <Link className="text-blue-700 underline" to={'/facilities/' + schedule.facility.id}>Xem lịch sử điểm rủi ro cơ sở</Link>}
    {report?.previousVersion && <Link className="block text-blue-700 underline" to={'/inspections/' + report.previousVersion.scheduleId}>Xem biên bản gốc</Link>}
    {report?.nextVersion ? <Link className="block text-blue-700 underline" to={'/inspections/' + report.nextVersion.scheduleId}>Mở phiên bản chỉnh sửa</Link>
      : report?.status === 'APPROVED' && (role === 'ADMIN' || role === 'INSPECTOR') && <section className={DETAIL_CARD}>
        <label className={FIELD_LABEL}>Lý do chỉnh sửa biên bản đã duyệt
          <textarea className={FIELD_INPUT} required maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} />
        </label>
        <button className={BUTTON} disabled={busy || !reason.trim()} onClick={() => run(revise)}>Tạo phiên bản chỉnh sửa</button>
      </section>}
    <AuditTimeline id={report?.id} key={(report?.updatedAt ?? '') + ':' + auditRefresh} />
  </main>;
}
