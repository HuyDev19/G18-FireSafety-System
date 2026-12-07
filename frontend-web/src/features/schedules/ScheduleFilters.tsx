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
  const invalidType = !!inspectionType && !isInspectionType(inspectionType);
  const invalidStatus = !!status && !isScheduleStatus(status);
  const invalidDates = !isScheduleRangeValid(fromDate || undefined, toDate || undefined);
  return (
    <div className="schedules-filters" role="group" aria-label="Bộ lọc lịch kiểm tra">
      <div className="schedules-filter-fields">
        <div className="schedules-field">
          <label htmlFor="schedule-status">Trạng thái</label>
          <select id="schedule-status" value={status} aria-invalid={invalidStatus || undefined} aria-describedby={invalidStatus ? 'schedule-filter-error' : undefined}
            onChange={(event) => { const value = event.target.value; if (value === '' || isScheduleStatus(value)) changeStatus(value); }}>
            <option value="">Tất cả trạng thái</option>
            {invalidStatus && <option value={status}>Trạng thái không hợp lệ</option>}
            {SCHEDULE_STATUSES.map((value) => <option key={value} value={value}>{scheduleStatusLabels[value]}</option>)}
          </select>
        </div>
        <div className="schedules-field">
          <label htmlFor="schedule-from">Từ ngày</label>
          <input id="schedule-from" type="date" value={fromDate} aria-invalid={invalidDates || undefined}
            aria-describedby={invalidDates ? 'schedule-filter-error schedule-date-help' : 'schedule-date-help'}
            onChange={(event) => onChange({ fromDate: event.target.value })} />
        </div>
        <div className="schedules-field">
          <label htmlFor="schedule-to">Đến ngày</label>
          <input id="schedule-to" type="date" value={toDate} aria-invalid={invalidDates || undefined}
            aria-describedby={invalidDates ? 'schedule-filter-error schedule-date-help' : 'schedule-date-help'}
            onChange={(event) => onChange({ toDate: event.target.value })} />
        </div>
        <div className="schedules-field">
          <label htmlFor="schedule-type">Loại kiểm tra</label>
          <select id="schedule-type" value={inspectionType} disabled={!SCHEDULE_INSPECTION_TYPE_FILTER_AVAILABLE}
            aria-invalid={invalidType || undefined} aria-describedby={invalidType ? 'schedule-filter-error schedule-type-help' : 'schedule-type-help'}
            onChange={(event) => { const value = event.target.value; if (value === '' || isInspectionType(value)) onChange({ inspectionType: value }); }}>
            <option value="">Tất cả loại kiểm tra</option>
            {invalidType && <option value={inspectionType}>Loại kiểm tra không hợp lệ</option>}
            {INSPECTION_TYPES.map((value) => <option key={value} value={value}>{inspectionTypeLabels[value]}</option>)}
          </select>
        </div>
        <button type="button" className="schedules-button schedules-reset" onClick={onReset} disabled={!canReset}>
          <RotateCcw size={16} aria-hidden="true" />Đặt lại bộ lọc
        </button>
      </div>
      <div className="schedules-filter-notes">
        <p id="schedule-date-help">Ngày lọc và ngày dự kiến tính theo UTC. Lịch mới dùng 08:30 giờ Việt Nam (01:30 UTC).</p>
        <p id="schedule-type-help">{SCHEDULE_INSPECTION_TYPE_FILTER_AVAILABLE
          ? 'Lọc loại kiểm tra trên toàn bộ kết quả từ máy chủ.'
          : 'Bộ lọc loại kiểm tra chưa khả dụng, đang chờ Backend hỗ trợ.'}</p>
      </div>
      {error && <p id="schedule-filter-error" className="schedules-filter-error" role="alert">{error}</p>}
    </div>
  );
}
