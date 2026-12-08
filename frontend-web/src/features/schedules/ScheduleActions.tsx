import { isScheduleOverlayAnchorVisible } from './scheduleOverlayVisibility';
import { createContext, useContext, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronDown } from 'lucide-react';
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
  const { actor, onAction } = useContext(ScheduleActionsContext), helpId = useId(), menuId = useId();
  const root = useRef<HTMLDetailsElement>(null), popup = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false), initialFocus = useRef<'first' | 'last'>('first');
  const actions = (['reschedule', 'cancel', 'start'] as const).filter((action) => canUpdateSchedule(schedule, action, actor));
  const inspection = scheduleInspectionAccess(schedule, actor), available = !!actions.length || !!inspection;
  const expanded = open && available;
  function close(restore = false) {
    if (root.current) root.current.open = false;
    setOpen(false);
    if (restore) root.current?.querySelector('summary')?.focus({ preventScroll: true });
  }
  useLayoutEffect(() => {
    const node = popup.current;
    if (!expanded || !node) return;
    if (typeof node.showPopover === 'function') { node.setAttribute('popover', 'manual'); node.showPopover(); }
    const place = () => {
      const trigger = root.current?.querySelector('summary');
      if (trigger && !isScheduleOverlayAnchorVisible(trigger)) { close(); return; }
      const anchor = trigger?.getBoundingClientRect();
      if (!anchor) return;
      const viewport = window.visualViewport, left = viewport?.offsetLeft ?? 0, top = viewport?.offsetTop ?? 0;
      const width = Math.min(document.documentElement.clientWidth, viewport?.width ?? window.innerWidth);
      const height = viewport?.height ?? window.innerHeight;
      node.style.width = Math.min(288, Math.max(0, width - 24)) + 'px';
      node.style.maxHeight = Math.max(0, height - 24) + 'px';
      const below = Math.max(0, top + height - anchor.bottom - 16), above = Math.max(0, anchor.top - top - 16);
      const down = below >= node.getBoundingClientRect().height || below >= above;
      node.style.maxHeight = (down ? below : above) + 'px';
      const bounds = node.getBoundingClientRect();
      node.style.left = Math.max(left + 12, Math.min(anchor.right - bounds.width, left + width - bounds.width - 12)) + 'px';
      node.style.top = (down ? anchor.bottom + 4 : Math.max(top + 12, anchor.top - bounds.height - 4)) + 'px';
    };
    place();
    const items = [...node.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)')];
    const target = initialFocus.current === 'last' ? items[items.length - 1] : items[0];
    focusItem(target ?? node); initialFocus.current = 'first';
    const scroll = (event: Event) => { if (!(event.target instanceof Node) || !node.contains(event.target)) place(); };
    const outside = (event: PointerEvent) => { if (event.target instanceof Node && !root.current?.contains(event.target)) close(); };
    const resize = new ResizeObserver(place); resize.observe(node);
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('resize', place); window.addEventListener('scroll', scroll, true);
    window.visualViewport?.addEventListener('resize', place); window.visualViewport?.addEventListener('scroll', place);
    return () => {
      resize.disconnect(); document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('resize', place); window.removeEventListener('scroll', scroll, true);
      window.visualViewport?.removeEventListener('resize', place); window.visualViewport?.removeEventListener('scroll', place);
      if (typeof node.hidePopover === 'function' && node.matches(':popover-open')) node.hidePopover();
    };
  }, [expanded, schedule.id]);
  function focusItem(item: HTMLElement) {
    item.focus({ preventScroll: true });
    const bounds = popup.current?.getBoundingClientRect(), rect = item.getBoundingClientRect();
    if (bounds && popup.current) {
      if (rect.top < bounds.top) popup.current.scrollTop -= bounds.top - rect.top;
      else if (rect.bottom > bounds.bottom) popup.current.scrollTop += rect.bottom - bounds.bottom;
    }
  }
  function menuKey(event: KeyboardEvent<HTMLDivElement>) {
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)')];
    const index = items.indexOf(document.activeElement as HTMLElement);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
      : event.key === 'ArrowDown' ? (index + 1) % items.length
        : event.key === 'ArrowUp' ? (index - 1 + items.length) % items.length : null;
    if (next !== null) { event.preventDefault(); if (items[next]) focusItem(items[next]); }
    else if (event.key === 'Tab') {
      const controls = [...document.querySelectorAll<HTMLElement>('button, input, select, textarea, summary, a[href], [tabindex]')]
        .filter((e) => !popup.current?.contains(e) && !e.matches(':disabled') && e.tabIndex >= 0 && e.getClientRects().length > 0);
      const trigger = root.current?.querySelector('summary'), position = controls.findIndex((e) => e === trigger);
      const target = controls[position + (event.shiftKey ? -1 : 1)];
      if (target) { event.preventDefault(); close(); target.focus(); }
      else close();
    } else if (event.key === ' ' && event.target instanceof HTMLAnchorElement) { event.preventDefault(); event.target.click(); }
  }
  function runAction(action: ScheduleAction) {
    const current = useAuthStore.getState();
    if (hasAuthenticatedSession(current) && current.user?.id === actor?.id && current.user?.role === actor?.role
      && canUpdateSchedule(schedule, action, current.user)) {
      close(true); onAction(schedule, action);
    } else close(true);
  }
  function actionButton(action: ScheduleAction) {
    return <button type="button" role="menuitem" tabIndex={-1} key={action} data-action={action} onClick={() => runAction(action)}>{scheduleActionLabels[action]}</button>;
  }
  if (!available) return <span className="schedules-action-empty">Không có thao tác</span>;
  return <details ref={root} className="schedules-actions" onToggle={(event) => setOpen(event.currentTarget.open)}
    onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) close(); }}
    onKeyDown={(event) => { if (event.key === 'Escape' && expanded) { event.preventDefault(); event.stopPropagation(); close(true); } }}>
    <summary aria-label={'Thao tác lịch ' + schedule.facility.code} aria-haspopup="menu" aria-expanded={expanded} aria-controls={expanded ? menuId : undefined}
      onKeyDown={(event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault(); initialFocus.current = event.key === 'ArrowUp' ? 'last' : 'first';
          if (root.current) root.current.open = true; setOpen(true);
        }
      }}>Thao tác<ChevronDown size={18} strokeWidth={1.75} aria-hidden="true" /></summary>
    {expanded && <div ref={popup} id={menuId} className="schedules-action-options" role="menu" tabIndex={-1}
      aria-label={'Thao tác lịch ' + schedule.facility.code} onKeyDown={menuKey}>
      {actions.filter((action) => action !== 'cancel').map(actionButton)}
      {inspection && (inspection.enabled ? <Link role="menuitem" tabIndex={-1} to={'/inspections/' + encodeURIComponent(schedule.id)}
        aria-describedby={inspection.explanation ? helpId : undefined} onClick={(event) => {
          const current = useAuthStore.getState();
          if (!hasAuthenticatedSession(current) || current.user?.id !== actor?.id || current.user?.role !== actor?.role
            || !scheduleInspectionAccess(schedule, current.user)?.enabled) event.preventDefault();
          close(true);
        }}>{inspection.label}</Link> : <button type="button" role="menuitem" tabIndex={-1} disabled aria-describedby={helpId}>{inspection.label}</button>)}
      {inspection?.explanation && <p className="schedules-action-help" id={helpId}>{inspection.explanation}</p>}
      {actions.includes('cancel') && <div className="schedules-action-destructive" role="none">{actionButton('cancel')}</div>}
    </div>}
  </details>;
}
