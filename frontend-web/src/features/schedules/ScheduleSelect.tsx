import type { ComponentPropsWithoutRef } from 'react';
import { ChevronDown } from 'lucide-react';

/** Keep the browser's select behavior; replace only its visual disclosure icon. */
export function ScheduleSelect(props: ComponentPropsWithoutRef<'select'>) {
  return <div className="schedules-select-control">
    <select {...props} />
    <span className="schedules-select-icon" aria-hidden="true"><ChevronDown size={18} strokeWidth={1.75} /></span>
  </div>;
}
