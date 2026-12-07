import { createContext, useContext, useId } from 'react';
import { Link } from 'react-router-dom';
import { useAuthStore } from '../../stores/useAuthStore';
import { hasAuthenticatedSession } from '../auth/authRouting';
import { canUpdateSchedule, scheduleInspectionAccess, type ScheduleAction, type ScheduleActor } from './schedulePermissions';
import type { Schedule } from './schedules.types';

export const ScheduleActionsContext = createContext<{
  actor: ScheduleActor | null;
  onAction: (schedule: Schedule, action: ScheduleAction) => void;
}>({ actor: null, onAction: () => {} });
export const scheduleActionLabels: Record<ScheduleAction, string> = {
  reschedule: 'Dời lịch', cancel: 'Hủy lịch', start: 'Chuyển sang đang kiểm tra',
};

export function ScheduleActions({ schedule }: { schedule: Schedule }) {
  const { actor, onAction } = useContext(ScheduleActionsContext), helpId = useId();
  const actions = (['reschedule', 'cancel', 'start'] as const).filter((action) => canUpdateSchedule(schedule, action, actor));
  const inspection = scheduleInspectionAccess(schedule, actor);
  if (!actions.length && !inspection) return <span className="schedules-action-empty">Không có thao tác</span>;
  return <details className="schedules-actions">
    <summary aria-label={`Thao tác lịch ${schedule.facility.code}`}>Thao tác</summary>
    <div className="schedules-action-options">
      {actions.map((action) => <button type="button" className="schedules-button" key={action} data-action={action} onClick={(event) => {
        const current = useAuthStore.getState();
        if (hasAuthenticatedSession(current) && current.user?.id === actor?.id && current.user?.role === actor?.role
          && canUpdateSchedule(schedule, action, current.user)) onAction(schedule, action);
        event.currentTarget.closest('details')?.removeAttribute('open');
      }}>{scheduleActionLabels[action]}</button>)}
      {inspection && (inspection.enabled ? <Link className="schedules-button" to={`/inspections/${encodeURIComponent(schedule.id)}`}
        aria-describedby={inspection.explanation ? helpId : undefined} onClick={(event) => {
          const current = useAuthStore.getState();
          if (!hasAuthenticatedSession(current) || current.user?.id !== actor?.id || current.user?.role !== actor?.role
            || !scheduleInspectionAccess(schedule, current.user)?.enabled) event.preventDefault();
        }}>{inspection.label}</Link> : <button type="button" className="schedules-button" disabled aria-describedby={helpId}>{inspection.label}</button>)}
      {inspection?.explanation && <p className="schedules-action-help" id={helpId}>{inspection.explanation}</p>}
    </div>
  </details>;
}
