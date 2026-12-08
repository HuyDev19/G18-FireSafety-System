import { ScheduleSelect } from './ScheduleSelect';
import { ScheduleDateInput } from './ScheduleDateInput';
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { X } from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { hasAuthenticatedSession } from '../auth/authRouting';
import { isScheduleDate, serializeSchedulePlannedDate } from './scheduleDates';
import { createSchedule, ScheduleCreateError, type ScheduleCreateErrors } from './scheduleCreate.api';
import { getScheduleFacilities, getScheduleInspectors, type ScheduleChoice } from './scheduleLookups.api';
import { ScheduleLookupField } from './ScheduleLookupField';
import { useScheduleLookups } from './useScheduleLookups';
import { inspectionTypeLabels, isInspectionType } from './schedules.presentation';
import { INSPECTION_TYPES, type CreatedSchedule, type InspectionType } from './schedules.types';

export type ScheduleCreationSession = Pick<ReturnType<typeof useAuthStore.getState>, 'user' | 'token' | 'isMfaAuthenticated'>;
export function canCreateSchedule(session: ScheduleCreationSession): boolean {
  return hasAuthenticatedSession(session) && (session.user?.role === 'ADMIN' || session.user?.role === 'LEADER');
}
interface Props { session: ScheduleCreationSession; onClose: (uncertain: boolean) => void; onCreated: (schedule: CreatedSchedule) => void }
const riskGuidance = { HIGH: 'Cao · Gợi ý chu kỳ 3 tháng', MEDIUM: 'Trung bình · Gợi ý chu kỳ 6 tháng', LOW: 'Thấp · Gợi ý chu kỳ 12 tháng' };

export function CreateScheduleModal({ session, onClose, onCreated }: Props) {
  const dialog = useRef<HTMLDialogElement>(null), mounted = useRef(false), pending = useRef(false);
  const errorFocus = useRef<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const [facility, setFacility] = useState<ScheduleChoice | null>(null), [inspector, setInspector] = useState<ScheduleChoice | null>(null);
  const [inspectionType, setInspectionType] = useState<InspectionType>('PERIODIC'), [day, setDay] = useState('');
  const [busy, setBusy] = useState(false), [errors, setErrors] = useState<ScheduleCreateErrors>({});
  const [openLookup, setOpenLookup] = useState<'facility' | 'inspector' | null>(null);
  const [failure, setFailure] = useState<ScheduleCreateError | null>(null);
  const facilities = useScheduleLookups(getScheduleFacilities), inspectors = useScheduleLookups(getScheduleInspectors);
  function ownsSession() {
    const next = useAuthStore.getState();
    return next.user === session.user && next.token === session.token && next.isMfaAuthenticated === session.isMfaAuthenticated && canCreateSchedule(next);
  }
  useEffect(() => {
    mounted.current = true;
    const node = dialog.current, previous = document.activeElement;
    const unsubscribe = useAuthStore.subscribe(() => {
      const next = useAuthStore.getState();
      if (next.user !== session.user || next.token !== session.token || next.isMfaAuthenticated !== session.isMfaAuthenticated) controller.current?.abort();
    });
    node?.showModal(); node?.querySelector<HTMLInputElement>('#create-facility-search')?.focus();
    return () => {
      mounted.current = false; controller.current?.abort(); unsubscribe(); node?.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, [session]);
  function focusError(fields: ScheduleCreateErrors) {
    const first = fields.facilityId ? '#create-facility-search' : fields.inspectorId ? '#create-inspector-search'
      : fields.plannedDate ? '#create-planned-date' : fields.inspectionType ? '#create-inspection-type' : '#create-schedule-error';
    errorFocus.current = first;
  }
  useLayoutEffect(() => {
    if (!busy && errorFocus.current) {
      dialog.current?.querySelector<HTMLElement>(errorFocus.current)?.focus();
      errorFocus.current = null;
    }
  }, [busy, errors, failure]);
  function modalKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return; }
    if (event.key !== 'Tab') return;
    const node = dialog.current;
    if (!node) return;
    const controls = [...node.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href], [tabindex]')]
      .filter((element) => !element.matches(':disabled') && element.tabIndex >= 0 && element.getClientRects().length > 0);
    const first = controls[0], last = controls[controls.length - 1], active = document.activeElement;
    if (!first) { event.preventDefault(); node.focus(); }
    else if (event.shiftKey && (active === first || !node.contains(active))) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && (active === last || !node.contains(active))) { event.preventDefault(); first.focus(); }
  }
  function edit(field: keyof ScheduleCreateErrors) {
    setErrors((previous) => ({ ...previous, [field]: undefined }));
    if (!failure?.uncertain) setFailure(null);
  }
  function close() { if (!pending.current) onClose(!!failure?.uncertain); }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || failure?.uncertain || !ownsSession()) return;
    const invalid: ScheduleCreateErrors = {};
    if (!facility?.eligible) invalid.facilityId = 'Vui lòng chọn một cơ sở từ kết quả tìm kiếm.';
    if (!inspector?.eligible) invalid.inspectorId = 'Vui lòng chọn cán bộ đang hoạt động.';
    if (!isScheduleDate(day)) invalid.plannedDate = day ? 'Ngày dự kiến không hợp lệ.' : 'Vui lòng chọn ngày dự kiến.';
    if (!isInspectionType(inspectionType)) invalid.inspectionType = 'Vui lòng chọn loại kiểm tra hợp lệ.';
    setErrors(invalid);
    if (Object.keys(invalid).length || !facility || !inspector) { focusError(invalid); return; }
    pending.current = true; setBusy(true); setFailure(null);
    const request = new AbortController(); controller.current = request;
    try {
      const result = await createSchedule({ facilityId: facility.id, inspectorId: inspector.id,
        inspectionType, plannedDate: serializeSchedulePlannedDate(day) }, request.signal);
      if (mounted.current && ownsSession() && !request.signal.aborted) onCreated(result);
    } catch (error: unknown) {
      if (mounted.current && ownsSession() && !request.signal.aborted) {
        const next = error instanceof ScheduleCreateError ? error : new ScheduleCreateError('UNKNOWN', true);
        setFailure(next); setErrors(next.fields); focusError(next.fields);
      }
    } finally {
      pending.current = false;
      if (mounted.current && ownsSession()) setBusy(false);
    }
  }
  return <dialog ref={dialog} className="schedules-create-modal schedules-new-modal" aria-labelledby="create-schedule-title" aria-describedby="create-schedule-help"
    onKeyDown={modalKeyDown} onCancel={(event) => { event.preventDefault(); close(); }}>
    <form noValidate onSubmit={(event) => { void submit(event); }}>
      <header className="schedules-modal-header"><div><h2 id="create-schedule-title">Tạo lịch kiểm tra</h2>
        <p id="create-schedule-help">Các trường có dấu * là bắt buộc.</p></div>
        <button type="button" className="schedules-button schedules-modal-close" aria-label="Đóng cửa sổ tạo lịch" disabled={busy} onClick={close}><X size={20} aria-hidden="true" /></button>
      </header>
      <div className="schedules-modal-body">
        {failure && <div className="schedules-create-error" id="create-schedule-error" role="alert" tabIndex={-1}>{failure.message}</div>}
        <div className="schedules-modal-columns">
          <ScheduleLookupField open={openLookup === 'facility'} onOpenChange={(open) => setOpenLookup((previous) => open ? 'facility' : previous === 'facility' ? null : previous)} kind="facility" lookup={facilities} selected={facility} busy={busy} error={errors.facilityId}
            onSelect={(value) => { setFacility(value); edit('facilityId'); }} />
          <ScheduleLookupField open={openLookup === 'inspector'} onOpenChange={(open) => setOpenLookup((previous) => open ? 'inspector' : previous === 'inspector' ? null : previous)} kind="inspector" lookup={inspectors} selected={inspector} busy={busy} error={errors.inspectorId}
            onSelect={(value) => { setInspector(value); edit('inspectorId'); }} />
        </div>

        <fieldset className="schedules-create-fields" disabled={busy}><legend className="schedules-visually-hidden">Thông tin lịch kiểm tra</legend>
          <div className="schedules-field"><label htmlFor="create-inspection-type">Loại kiểm tra *</label>
            <ScheduleSelect id="create-inspection-type" required value={inspectionType} aria-invalid={!!errors.inspectionType || undefined}
              aria-describedby={errors.inspectionType ? 'create-type-error' : undefined} onChange={(event) => { if (isInspectionType(event.target.value)) { setInspectionType(event.target.value); edit('inspectionType'); } }}>
              {INSPECTION_TYPES.map((type) => <option key={type} value={type}>{inspectionTypeLabels[type]}</option>)}</ScheduleSelect>
            {errors.inspectionType && <p className="schedules-field-error" id="create-type-error">{errors.inspectionType}</p>}</div>
          <div className="schedules-field"><label htmlFor="create-planned-date">Ngày dự kiến *</label>
            <ScheduleDateInput id="create-planned-date" label="Ngày dự kiến" required value={day} invalid={!!errors.plannedDate}
              describedBy={errors.plannedDate ? 'create-date-error' : undefined} onChange={(value) => { setDay(value); edit('plannedDate'); }} />
            {errors.plannedDate && <p className="schedules-field-error" id="create-date-error">{errors.plannedDate}</p>}</div>
        </fieldset>
        {facility && <p className="schedules-risk-guidance">Mức rủi ro: <strong>{facility.riskLevel ? riskGuidance[facility.riskLevel] : 'Chưa đủ dữ liệu để gợi ý chu kỳ'}</strong>.</p>}
        {inspectionType === 'PERIODIC' && <p className="schedules-periodic-help">Lịch định kỳ cần báo trước tối thiểu 3 ngày làm việc.</p>}
      </div>
      <footer className="schedules-modal-footer">{(busy || failure?.uncertain) && <p role="status">{busy ? 'Đang gửi yêu cầu. Vui lòng chờ xác nhận trước khi đóng.' : 'Đóng cửa sổ để kiểm tra danh sách trước khi tạo lại.'}</p>}
        <div><button type="button" className="schedules-button" disabled={busy} onClick={close}>Hủy bỏ</button>
          <button type="submit" className="schedules-button schedules-primary" disabled={busy || !!failure?.uncertain}>{busy ? 'Đang tạo lịch…' : 'Tạo lịch kiểm tra'}</button></div>
      </footer>
    </form>
  </dialog>;
}
