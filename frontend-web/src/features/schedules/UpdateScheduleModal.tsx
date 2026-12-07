import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { X } from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { hasAuthenticatedSession } from '../auth/authRouting';
import type { ScheduleCreationSession } from './CreateScheduleModal';
import { scheduleActionLabels } from './ScheduleActions';
import { canUpdateSchedule, type ScheduleAction } from './schedulePermissions';
import { buildScheduleUpdate, ScheduleUpdateError, updateSchedule, type ScheduleUpdateFields } from './scheduleUpdate.api';
import { formatScheduleDate, scheduleQueryDay } from './scheduleDates';
import { inspectionTypeLabels, scheduleStatusLabels } from './schedules.presentation';
import type { Schedule } from './schedules.types';

interface Props {
  schedule: Schedule; action: ScheduleAction; session: ScheduleCreationSession;
  onClose: (refresh: boolean) => void; onUpdated: (schedule: Schedule, action: ScheduleAction) => void;
}
export function UpdateScheduleModal({ schedule, action, session, onClose, onUpdated }: Props) {
  const dialog = useRef<HTMLDialogElement>(null), mounted = useRef(false), pending = useRef(false);
  const restoreHeading = useRef(false);
  const controller = useRef<AbortController | null>(null), errorFocus = useRef<string | null>(null);
  const [day, setDay] = useState(scheduleQueryDay(schedule.plannedDate) ?? ''), [note, setNote] = useState('');
  const [busy, setBusy] = useState(false), [fields, setFields] = useState<ScheduleUpdateFields>({});
  const [failure, setFailure] = useState<ScheduleUpdateError | null>(null);
  const blocked = !!failure && (failure.uncertain || failure.requiresRefresh);
  function ownsSession() {
    const next = useAuthStore.getState();
    return next.user === session.user && next.token === session.token && next.isMfaAuthenticated === session.isMfaAuthenticated
      && hasAuthenticatedSession(next) && canUpdateSchedule(schedule, action, next.user);
  }
  useEffect(() => {
    mounted.current = true;
    const node = dialog.current, previous = document.activeElement;
    const unsubscribe = useAuthStore.subscribe(() => { if (!ownsSession()) controller.current?.abort(); });
    node?.showModal();
    node?.querySelector<HTMLElement>(action === 'reschedule' ? '#update-schedule-day' : action === 'cancel' ? '#update-schedule-note' : '.schedules-modal-close')?.focus();
    return () => {
      mounted.current = false; controller.current?.abort(); unsubscribe(); node?.close();
      if (restoreHeading.current) document.querySelector<HTMLElement>('#schedules-title')?.focus();
      else if (previous instanceof HTMLElement && previous.isConnected) {
        // Opening an action closes its disclosure; restore to the visible summary.
        const details = previous.closest('details');
        if (details && !details.open) details.querySelector('summary')?.focus(); else previous.focus();
      } else document.querySelector<HTMLElement>('#schedules-title')?.focus();
    };
    // The modal is keyed by its immutable schedule/action/session snapshot.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schedule, action, session]);
  useLayoutEffect(() => {
    if (!busy && errorFocus.current) {
      dialog.current?.querySelector<HTMLElement>(errorFocus.current)?.focus(); errorFocus.current = null;
    }
  }, [busy, failure, fields]);
  function close() {
    if (!pending.current) { restoreHeading.current = blocked; onClose(blocked); }
  }
  function keyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return; }
    if (event.key !== 'Tab') return;
    const node = dialog.current;
    if (!node) return;
    const controls = [...node.querySelectorAll<HTMLElement>('button, input, textarea, a[href], [tabindex]')]
      .filter((element) => !element.matches(':disabled') && element.tabIndex >= 0 && element.getClientRects().length > 0);
    const first = controls[0], last = controls[controls.length - 1], active = document.activeElement;
    if (!first) { event.preventDefault(); node.focus(); }
    else if (event.shiftKey && (active === first || !node.contains(active))) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && (active === last || !node.contains(active))) { event.preventDefault(); first.focus(); }
  }
  function edit(field: keyof ScheduleUpdateFields) { setFields((value) => ({ ...value, [field]: undefined })); if (!blocked) setFailure(null); }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || blocked || !ownsSession()) return;
    try { buildScheduleUpdate(schedule, action, session.user, day, note); }
    catch (error) {
      if (error instanceof ScheduleUpdateError) {
        setFields(error.fields); setFailure(error);
        errorFocus.current = error.fields.day ? '#update-schedule-day' : error.fields.note ? '#update-schedule-note' : '#update-schedule-error';
      }
      return;
    }
    pending.current = true; setBusy(true); setFailure(null); setFields({});
    const request = new AbortController(); controller.current = request;
    try {
      const result = await updateSchedule(schedule, action, session.user, day, note, request.signal);
      if (mounted.current && ownsSession() && !request.signal.aborted) { restoreHeading.current = true; onUpdated(result, action); }
    } catch (error: unknown) {
      if (mounted.current && ownsSession() && !request.signal.aborted) {
        const next = error instanceof ScheduleUpdateError ? error : new ScheduleUpdateError('UNKNOWN', true);
        setFailure(next); setFields(next.fields);
        errorFocus.current = next.fields.day ? '#update-schedule-day' : next.fields.note ? '#update-schedule-note' : '#update-schedule-error';
      }
    } finally { pending.current = false; if (mounted.current && ownsSession()) setBusy(false); }
  }
  return <dialog ref={dialog} className="schedules-create-modal schedules-update-modal" aria-labelledby="update-schedule-title"
    aria-describedby="update-schedule-help" onKeyDown={keyDown} onCancel={(event) => { event.preventDefault(); close(); }}>
    <form noValidate onSubmit={(event) => { void submit(event); }}>
      <header className="schedules-modal-header"><div><h2 id="update-schedule-title">{scheduleActionLabels[action]}</h2>
        <p id="update-schedule-help">{action === 'cancel' ? 'Hủy lịch kiểm tra, không xóa lịch khỏi hệ thống.' : action === 'start' ? 'Xác nhận thay đổi trạng thái lịch; thao tác này không mở biểu mẫu kiểm tra.' : 'Chọn ngày mới và nhập lý do. Các trường có dấu * là bắt buộc.'}</p></div>
        <button type="button" className="schedules-button schedules-modal-close" aria-label="Đóng cửa sổ cập nhật lịch" disabled={busy} onClick={close}><X size={20} aria-hidden="true" /></button>
      </header>
      <div className="schedules-modal-body">
        {failure && <div className="schedules-create-error" id="update-schedule-error" role="alert" tabIndex={-1}>{failure.message}</div>}
        <dl className="schedules-update-context">
          <div><dt>Cơ sở</dt><dd>{schedule.facility.code} · {schedule.facility.name}</dd></div>
          <div><dt>Cán bộ phụ trách</dt><dd>{schedule.inspector.fullName}</dd></div>
          <div><dt>Ngày hiện tại</dt><dd>{formatScheduleDate(schedule.plannedDate)}</dd></div>
          <div><dt>Trạng thái hiện tại</dt><dd>{scheduleStatusLabels[schedule.status]}</dd></div>
          <div><dt>Loại kiểm tra</dt><dd>{inspectionTypeLabels[schedule.inspectionType]}</dd></div>
        </dl>
        {action !== 'start' && <fieldset className="schedules-update-fields" disabled={busy || blocked}><legend className="schedules-visually-hidden">Thông tin cập nhật</legend>
          {action === 'reschedule' && <div className="schedules-field"><label htmlFor="update-schedule-day">Ngày dự kiến mới *</label>
            <input id="update-schedule-day" type="date" required value={day} aria-invalid={!!fields.day || undefined} aria-describedby={`update-date-help${fields.day ? ' update-date-error' : ''}`}
              onChange={(event) => { setDay(event.target.value); edit('day'); }} />
            <p className="schedules-lookup-help" id="update-date-help">08:30 giờ Việt Nam (01:30 UTC).{schedule.status === 'OVERDUE' ? ` Lịch quá hạn sẽ trở về trạng thái ${scheduleStatusLabels.PLANNED}.` : ''}</p>
            {fields.day && <p className="schedules-field-error" id="update-date-error">{fields.day}</p>}</div>}
          <div className="schedules-field"><label htmlFor="update-schedule-note">{action === 'cancel' ? 'Lý do hủy lịch' : 'Lý do dời lịch'} *</label>
            <textarea id="update-schedule-note" rows={3} required value={note} aria-invalid={!!fields.note || undefined} aria-describedby={`update-note-help${fields.note ? ' update-note-error' : ''}`}
              onChange={(event) => { setNote(event.target.value); edit('note'); }} />
            <p className="schedules-lookup-help" id="update-note-help">{Array.from(note.trim()).length}/500 ký tự.</p>
            {fields.note && <p className="schedules-field-error" id="update-note-error">{fields.note}</p>}</div>
        </fieldset>}
        {action === 'reschedule' && schedule.inspectionType === 'PERIODIC' && <p className="schedules-periodic-help">Lịch định kỳ cần báo trước tối thiểu 3 ngày làm việc. Máy chủ kiểm tra điều kiện ngày; không tự loại ngày lễ tại đây.</p>}
      </div>
      <footer className="schedules-modal-footer"><p role="status">{busy ? 'Đang kiểm tra và cập nhật. Vui lòng chờ xác nhận.' : blocked ? 'Đóng cửa sổ để tải lại và kiểm tra dữ liệu.' : 'Chỉ cập nhật khi máy chủ xác nhận thành công.'}</p>
        <div><button type="button" className="schedules-button" disabled={busy} onClick={close}>{blocked ? 'Đóng và kiểm tra' : 'Quay lại'}</button>
          <button type="submit" className="schedules-button schedules-primary" disabled={busy || blocked}>{busy ? 'Đang cập nhật…' : action === 'start' ? 'Xác nhận chuyển trạng thái' : action === 'cancel' ? 'Xác nhận hủy lịch' : 'Lưu ngày mới'}</button></div>
      </footer>
    </form>
  </dialog>;
}
