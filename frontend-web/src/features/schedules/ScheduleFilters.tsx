import { ScheduleSelect } from './ScheduleSelect';
import { useEffect, useState } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { ScheduleDateInput } from './ScheduleDateInput';
import { RotateCcw } from 'lucide-react';
import { isScheduleRangeValid } from './scheduleDates';
import { isInspectionType, isScheduleStatus, inspectionTypeLabels, scheduleStatusLabels } from './schedules.presentation';
import { INSPECTION_TYPES, SCHEDULE_INSPECTION_TYPE_FILTER_AVAILABLE, SCHEDULE_STATUSES, type ScheduleStatus } from './schedules.types';

export interface ScheduleFilterValues { status: string; inspectionType: string; fromDate: string; toDate: string }
interface Props extends ScheduleFilterValues {
  error: string | null;
  canReset: boolean;
  onChange: (patch: Partial<ScheduleFilterValues>) => void;
  onReset: () => void;
}
export function ScheduleFilters({ status, inspectionType, fromDate, toDate, error, canReset, onChange, onReset }: Props) {
  function changeStatus(value: ScheduleStatus | '') { onChange({ status: value }); }
  const [resetVersion, setResetVersion] = useState(0);
  const [drafts, setDrafts] = useState({ from: false, to: false });
  const hasDraft = drafts.from || drafts.to;
  function trackDraft(field: 'from' | 'to', dirty: boolean) {
    setDrafts((previous) => previous[field] === dirty ? previous : { ...previous, [field]: dirty });
  }
  const location = useLocation(), navigationType = useNavigationType();
  // Back/Forward restores the URL, including drafts whose committed value stayed empty.
  useEffect(() => {
    if (navigationType === 'POP') { setResetVersion((value) => value + 1); setDrafts({ from: false, to: false }); }
  }, [location.key, navigationType]);
  const invalidType = !!inspectionType && !isInspectionType(inspectionType);
  const invalidStatus = !!status && !isScheduleStatus(status);
  const invalidDates = !isScheduleRangeValid(fromDate || undefined, toDate || undefined);
  return (
    <div className="schedules-filters" role="group" aria-label="Bộ lọc lịch kiểm tra">
      <div className="schedules-filter-fields">
        <div className="schedules-field">
          <label htmlFor="schedule-status">Trạng thái</label>
          <ScheduleSelect id="schedule-status" value={status} aria-invalid={invalidStatus || undefined} aria-describedby={invalidStatus ? 'schedule-filter-error' : undefined}
            onChange={(event) => { const value = event.target.value; if (value === '' || isScheduleStatus(value)) changeStatus(value); }}>
            <option value="">Tất cả trạng thái</option>
            {invalidStatus && <option value={status}>Trạng thái không hợp lệ</option>}
            {SCHEDULE_STATUSES.map((value) => <option key={value} value={value}>{scheduleStatusLabels[value]}</option>)}
          </ScheduleSelect>
        </div>
        <div className="schedules-field">
          <label htmlFor="schedule-from">Từ ngày</label>
          <ScheduleDateInput key={`from-${resetVersion}`} id="schedule-from" label="Từ ngày" commitOnBlur value={fromDate} invalid={invalidDates}
            describedBy={invalidDates ? 'schedule-filter-error' : undefined}
            onDraftChange={(dirty) => trackDraft('from', dirty)} onChange={(value) => onChange({ fromDate: value })} />
        </div>
        <div className="schedules-field">
          <label htmlFor="schedule-to">Đến ngày</label>
          <ScheduleDateInput key={`to-${resetVersion}`} id="schedule-to" label="Đến ngày" commitOnBlur value={toDate} invalid={invalidDates}
            describedBy={invalidDates ? 'schedule-filter-error' : undefined}
            onDraftChange={(dirty) => trackDraft('to', dirty)} onChange={(value) => onChange({ toDate: value })} />
        </div>
        <div className="schedules-field">
          <label htmlFor="schedule-type">Loại kiểm tra</label>
          <ScheduleSelect id="schedule-type" value={inspectionType} disabled={!SCHEDULE_INSPECTION_TYPE_FILTER_AVAILABLE}
            aria-invalid={invalidType || undefined} aria-describedby={invalidType ? 'schedule-filter-error schedule-type-help' : 'schedule-type-help'}
            onChange={(event) => { const value = event.target.value; if (value === '' || isInspectionType(value)) onChange({ inspectionType: value }); }}>
            <option value="">Tất cả loại kiểm tra</option>
            {invalidType && <option value={inspectionType}>Loại kiểm tra không hợp lệ</option>}
            {INSPECTION_TYPES.map((value) => <option key={value} value={value}>{inspectionTypeLabels[value]}</option>)}
          </ScheduleSelect>
        </div>
        <button type="button" className="schedules-button schedules-reset" onClick={() => { setResetVersion((value) => value + 1); setDrafts({ from: false, to: false }); onReset(); }} disabled={!canReset && !hasDraft}>
          <RotateCcw size={16} aria-hidden="true" />Đặt lại bộ lọc
        </button>
      </div>
      <div className="schedules-filter-notes">
        <p id="schedule-type-help">{SCHEDULE_INSPECTION_TYPE_FILTER_AVAILABLE
          ? 'Lọc theo loại kiểm tra.'
          : 'Bộ lọc loại kiểm tra chưa khả dụng.'}</p>
      </div>
      {error && <p id="schedule-filter-error" className="schedules-filter-error" role="alert">{error}</p>}
    </div>
  );
}
