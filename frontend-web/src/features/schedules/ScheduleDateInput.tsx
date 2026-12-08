import { isScheduleOverlayAnchorVisible } from './scheduleOverlayVisibility';
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { isScheduleDate, scheduleToday } from './scheduleDates';

/** Display parsing is deliberately independent of locale and browser date segments. */
export function parseScheduleDateInput(text: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text.trim());
  if (!match || match[3] === '0000') return null;
  const day = `${match[3]}-${match[2]}-${match[1]}`;
  return isScheduleDate(day) ? day : null;
}
export function formatScheduleDateInput(day: string): string {
  return isScheduleDate(day) ? `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}` : day;
}

/** Separators are presentation only: never pad or correct a day/month/year. */
export function maskScheduleDateDigits(digits: string): string {
  return digits.slice(0, 2) + (digits.length >= 2 ? '/' + digits.slice(2, 4) : '')
    + (digits.length >= 4 ? '/' + digits.slice(4) : '');
}
function digitCount(text: string): number { return text.replace(/\D/g, '').length; }
function caretAfterDigits(text: string, count: number, forward = true): number {
  if (!count) return 0;
  let position = 0, seen = 0;
  while (position < text.length && seen < count) { if (/\d/.test(text[position])) seen++; position++; }
  if (forward && text[position] === '/') position++;
  return position;
}

interface Props {
  id: string; label: string; value: string; onChange: (day: string) => void;
  onDraftChange?: (dirty: boolean) => void;
  commitOnBlur?: boolean; required?: boolean; invalid?: boolean; describedBy?: string;
}
const monthFormat = new Intl.DateTimeFormat('vi-VN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dateLabel = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
function shiftDay(day: string, amount: number): string {
  const date = new Date(`${day}T00:00:00Z`); date.setUTCDate(date.getUTCDate() + amount);
  const next = date.toISOString().slice(0, 10);
  return /^\d{4}-/.test(next) && next >= '0001-01-01' ? next : day;
}
function shiftMonth(day: string, amount: number): string {
  const date = new Date(`${day.slice(0, 7)}-01T00:00:00Z`); date.setUTCMonth(date.getUTCMonth() + amount);
  const first = date.toISOString().slice(0, 10);
  if (!/^\d{4}-/.test(first) || first < '0001-01-01') return day;
  const last = new Date(date); last.setUTCMonth(last.getUTCMonth() + 1, 0);
  return `${first.slice(0, 7)}-${String(Math.min(Number(day.slice(8)), last.getUTCDate())).padStart(2, '0')}`;
}

export function ScheduleDateInput({ id, label, value, onChange, onDraftChange, commitOnBlur = false, required, invalid, describedBy }: Props) {
  const [draft, setDraft] = useState(() => formatScheduleDateInput(value));
  const [touched, setTouched] = useState(false), [open, setOpen] = useState(false);
  const [activeDay, setActiveDay] = useState(scheduleToday);
  const input = useRef<HTMLInputElement>(null), grid = useRef<HTMLTableElement>(null);
  const root = useRef<HTMLDivElement>(null), picker = useRef<HTMLElement>(null);
  const lastEmitted = useRef(value), focusDay = useRef(false);
  const caret = useRef<number | null>(null);
  const beforeEdit = useRef<{ start: number; end: number } | null>(null);
  // Parent echoes from modal validation must never replace partial keyboard input.
  useEffect(() => {
    if (value !== lastEmitted.current) {
      lastEmitted.current = value; setDraft(formatScheduleDateInput(value)); setTouched(false); setOpen(false);
    }
  }, [value]);
  useLayoutEffect(() => {
    const node = picker.current;
    if (!open || !node) return;
    // Keep the picker in its field's DOM for blur handling and modal focus traps.
    // The browser top layer lets it escape overflow without a layout footprint.
    if (typeof node.showPopover === 'function') { node.setAttribute('popover', 'manual'); node.showPopover(); }
    const place = () => {
      if (input.current && !isScheduleOverlayAnchorVisible(input.current)) { closePicker(false); return; }
      const anchor = input.current?.getBoundingClientRect();
      if (!anchor) return;
      const viewport = window.visualViewport;
      const left = viewport?.offsetLeft ?? 0, top = viewport?.offsetTop ?? 0;
      const width = Math.min(document.documentElement.clientWidth, viewport?.width ?? window.innerWidth);
      const height = viewport?.height ?? window.innerHeight;
      node.style.width = `${Math.min(352, Math.max(280, anchor.width), Math.max(0, width - 24))}px`;
      node.style.maxHeight = `${Math.max(0, height - 24)}px`;
      const below = Math.max(0, top + height - anchor.bottom - 16), above = Math.max(0, anchor.top - top - 16);
      const down = below >= node.getBoundingClientRect().height || below >= above;
      node.style.maxHeight = `${down ? below : above}px`;
      const bounds = node.getBoundingClientRect();
      node.style.left = `${Math.max(left + 12, Math.min(anchor.left, left + width - bounds.width - 12))}px`;
      node.style.top = `${down ? anchor.bottom + 4 : Math.max(top + 12, anchor.top - bounds.height - 4)}px`;
    };
    place();
    const scroll = (event: Event) => { if (!(event.target instanceof Node) || !node.contains(event.target)) place(); };
    const resize = new ResizeObserver(place); resize.observe(node);
    window.addEventListener('resize', place); window.addEventListener('scroll', scroll, true);
    window.visualViewport?.addEventListener('resize', place); window.visualViewport?.addEventListener('scroll', place);
    return () => {
      resize.disconnect(); window.removeEventListener('resize', place); window.removeEventListener('scroll', scroll, true);
      window.visualViewport?.removeEventListener('resize', place); window.visualViewport?.removeEventListener('scroll', place);
      if (typeof node.hidePopover === 'function' && node.matches(':popover-open')) node.hidePopover();
    };
  }, [open]);
  useLayoutEffect(() => {
    if (open && focusDay.current) {
      const button = grid.current?.querySelector<HTMLButtonElement>('[tabindex="0"]');
      button?.focus({ preventScroll: true }); focusDay.current = false;
      if (button && picker.current) {
        const cell = button.getBoundingClientRect(), bounds = picker.current.getBoundingClientRect();
        if (cell.top < bounds.top) picker.current.scrollTop -= bounds.top - cell.top;
        else if (cell.bottom > bounds.bottom) picker.current.scrollTop += cell.bottom - bounds.bottom;
      }
    }
  }, [open, activeDay]);
  useLayoutEffect(() => {
    const position = caret.current; caret.current = null;
    if (position !== null && input.current === document.activeElement) input.current?.setSelectionRange(position, position);
  });
  const parsed = parseScheduleDateInput(draft), empty = draft.trim() === '';
  const localError = touched && (!empty || required) && !parsed
    ? empty ? 'Vui lòng nhập ngày theo định dạng dd/mm/yyyy.'
      : /^\d{2}\/\d{2}\/\d{4}$/.test(draft.trim()) ? 'Ngày không tồn tại. Vui lòng kiểm tra lại.'
        : 'Nhập đủ ngày, tháng và năm theo định dạng dd/mm/yyyy.' : null;
  function emit(day: string) {
    onDraftChange?.(false);
    if (commitOnBlur && day === lastEmitted.current) return;
    lastEmitted.current = day; onChange(day);
  }

  function changeDraft(text: string, position: number) {
    caret.current = text === draft ? null : position;
    // Also restore no-op edits (e.g. a ninth digit), which need no React render.
    if (input.current) { input.current.value = text; input.current.setSelectionRange(position, position); }
    setDraft(text); setTouched(false);
    onDraftChange?.(text !== formatScheduleDateInput(value));
    if (!commitOnBlur) emit(parseScheduleDateInput(text) ?? '');
  }
  function erase(start: number, end: number, backwards: boolean) {
    const digits = draft.replace(/\D/g, '');
    let first = digitCount(draft.slice(0, start)), last = digitCount(draft.slice(0, end));
    if (start === end) { if (backwards) first = Math.max(0, first - 1); else last = Math.min(digits.length, last + 1); }
    // Selecting only a separator must not delete unselected data.
    const text = maskScheduleDateDigits(digits.slice(0, first) + digits.slice(last));
    changeDraft(text, caretAfterDigits(text, first, false));
  }
  function nativeEdit(node: HTMLInputElement, inputType: string) {
    const raw = node.value, position = node.selectionStart ?? raw.length;
    const digits = raw.replace(/\D/g, '');
    if (/[^\d/]/.test(raw) || digits.length > 8) {
      node.value = draft;
      node.setSelectionRange(beforeEdit.current?.start ?? Math.max(0, position - 1), beforeEdit.current?.end ?? Math.max(0, position - 1));
    } else if (inputType.startsWith('delete') && digits === draft.replace(/\D/g, '') && raw.length < draft.length) {
      // Mobile/assistive edits may send input without a keyboard event.
      const backwards = inputType.endsWith('Backward');
      erase(beforeEdit.current?.start ?? position + (backwards ? 1 : 0), beforeEdit.current?.end ?? position + (backwards ? 1 : 0), backwards);
    } else {
      const text = maskScheduleDateDigits(digits);
      changeDraft(text, caretAfterDigits(text, digitCount(raw.slice(0, position)), !inputType.startsWith('delete')));
    }
    beforeEdit.current = null;
  }

  function commit() {
    setTouched(true);
    if (parsed || empty) { if (parsed) setDraft(formatScheduleDateInput(parsed)); emit(parsed ?? ''); }
  }
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!(event.target instanceof Node) || root.current?.contains(event.target)) return;
      // Closing removes the focused day before the browser's next focus event.
      // Preserve normal blur validation without stealing focus from another control.
      if (commitOnBlur) commit(); else setTouched(true);
      const restore = picker.current?.contains(document.activeElement)
        && !(event.target instanceof Element && event.target.closest('button, input, select, textarea, a[href], [tabindex]'));
      setOpen(false); if (restore) input.current?.focus({ preventScroll: true });
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [open, draft, commitOnBlur, required, value, onChange, onDraftChange]);
  function closePicker(restore = true) { setOpen(false); if (restore) input.current?.focus({ preventScroll: true }); }
  function choose(day: string) { setDraft(formatScheduleDateInput(day)); setTouched(false); emit(day); closePicker(); }
  function move(day: string) { focusDay.current = true; setActiveDay(day); }
  function pickerKey(event: KeyboardEvent<HTMLButtonElement>) {
    const weekday = (new Date(`${activeDay}T00:00:00Z`).getUTCDay() + 6) % 7;
    const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -weekday, End: 6 - weekday }[event.key];
    if (offset !== undefined) { event.preventDefault(); move(shiftDay(activeDay, offset)); }
    else if (event.key === 'PageUp' || event.key === 'PageDown') {
      event.preventDefault(); move(shiftMonth(activeDay, (event.key === 'PageUp' ? -1 : 1) * (event.shiftKey ? 12 : 1)));
    }
  }
  const first = `${activeDay.slice(0, 7)}-01`, firstDate = new Date(`${first}T00:00:00Z`);
  const start = (firstDate.getUTCDay() + 6) % 7;
  const last = new Date(firstDate); last.setUTCMonth(last.getUTCMonth() + 1, 0);
  const cells = Array.from({ length: Math.ceil((start + last.getUTCDate()) / 7) * 7 }, (_, i) => {
    const number = i - start + 1;
    return number > 0 && number <= last.getUTCDate() ? `${first.slice(0, 7)}-${String(number).padStart(2, '0')}` : null;
  });
  return <div ref={root} className="schedules-date-field" onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) { if (commitOnBlur) commit(); else setTouched(true); closePicker(false); }
  }} onKeyDown={(event) => {
    if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); closePicker(); }
  }}>
    <div className="schedules-date-control">
      <input ref={input} id={id} type="text" inputMode="numeric" placeholder="dd/mm/yyyy" autoComplete="off" spellCheck={false}
        value={draft} required={required} aria-invalid={!!localError || invalid || undefined}
        aria-describedby={[`${id}-format`, describedBy, localError ? `${id}-input-error` : ''].filter(Boolean).join(' ')}
        onBeforeInput={(event) => { beforeEdit.current = { start: event.currentTarget.selectionStart ?? 0, end: event.currentTarget.selectionEnd ?? 0 }; }}
        onChange={(event) => nativeEdit(event.currentTarget, (event.nativeEvent as InputEvent).inputType ?? '')}
        onPaste={(event) => {
          event.preventDefault();
          const text = event.clipboardData.getData('text').trim();
          if (!/^[\d/]+$/.test(text)) return;
          const node = event.currentTarget, start = digitCount(draft.slice(0, node.selectionStart ?? 0)), end = digitCount(draft.slice(0, node.selectionEnd ?? 0));
          const digits = draft.replace(/\D/g, ''), inserted = text.replace(/\D/g, '');
          const next = digits.slice(0, start) + inserted + digits.slice(end);
          if (next.length > 8) return; // Reject overflow atomically; never discard a year suffix.
          const masked = maskScheduleDateDigits(next);
          changeDraft(masked, caretAfterDigits(masked, start + inserted.length));
        }} onKeyDown={(event) => {
          const node = event.currentTarget, start = node.selectionStart ?? 0, end = node.selectionEnd ?? start;
          beforeEdit.current = /^\d$/.test(event.key) ? { start, end } : null;
          if (!event.ctrlKey && !event.metaKey && !event.altKey && !event.nativeEvent.isComposing) {
            if (event.key === 'Backspace' || event.key === 'Delete') {
              event.preventDefault(); erase(start, end, event.key === 'Backspace'); return;
            }
            if (event.key === '/') {
              event.preventDefault();
              // A typed slash advances across the existing mask; it never inserts a duplicate.
              if (start === end) node.setSelectionRange(start + (draft[start] === '/' ? 1 : 0), start + (draft[start] === '/' ? 1 : 0));
              return;
            }
          }
          if (event.key === 'Enter') { setTouched(true); if (commitOnBlur) { event.preventDefault(); commit(); } }
          if (event.altKey && event.key === 'ArrowDown') {
            event.preventDefault(); focusDay.current = true; setActiveDay(parsed ?? scheduleToday()); setOpen(true);
          }
        }} />
      <button type="button" className="schedules-date-trigger" aria-label={`Chọn ${label.toLocaleLowerCase('vi-VN')} bằng lịch`}
        aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? `${id}-picker` : undefined} onClick={() => {
          if (open) closePicker(); else { focusDay.current = true; setActiveDay(parsed ?? scheduleToday()); setOpen(true); }
        }}><CalendarDays size={18} aria-hidden="true" /></button>
    </div>
    <span id={`${id}-format`} className="schedules-visually-hidden">Định dạng ngày/tháng/năm, ví dụ 08/12/2026. Alt và mũi tên xuống để mở lịch.</span>
    {localError && <p id={`${id}-input-error`} className="schedules-field-error" role="alert">{localError}</p>}
    {open && <section ref={picker} role="dialog" id={`${id}-picker`} className="schedules-date-picker" aria-label={`Lịch chọn ${label.toLocaleLowerCase('vi-VN')}`}>
      <div className="schedules-date-picker-heading">
        <button type="button" aria-label="Tháng trước" disabled={activeDay.slice(0, 7) === '0001-01'} onClick={() => setActiveDay(shiftMonth(activeDay, -1))}><ChevronLeft size={18} aria-hidden="true" /></button>
        <strong id={`${id}-month`} aria-live="polite">{monthFormat.format(firstDate)}</strong>
        <button type="button" aria-label="Tháng sau" disabled={activeDay.slice(0, 7) === '9999-12'} onClick={() => setActiveDay(shiftMonth(activeDay, 1))}><ChevronRight size={18} aria-hidden="true" /></button>
      </div>
      <table ref={grid} role="grid" aria-labelledby={`${id}-month`}><thead><tr>{['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((name, i) =>
        <th key={name} scope="col" abbr={['Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy', 'Chủ nhật'][i]}>{name}</th>)}</tr></thead>
        <tbody>{Array.from({ length: cells.length / 7 }, (_, row) => <tr key={row}>{cells.slice(row * 7, row * 7 + 7).map((day, i) =>
          <td key={day ?? `empty-${i}`} aria-selected={day ? day === parsed : undefined}>{day && <button type="button" tabIndex={day === activeDay ? 0 : -1}
            aria-label={dateLabel.format(new Date(`${day}T00:00:00Z`))} aria-current={day === scheduleToday() ? 'date' : undefined}
            onFocus={() => setActiveDay(day)} onKeyDown={pickerKey} onClick={() => choose(day)}>{Number(day.slice(8))}</button>}</td>)}</tr>)}</tbody>
      </table>
      <div className="schedules-date-picker-footer"><button type="button" onClick={() => choose(scheduleToday())}>Hôm nay</button>
        <button type="button" onClick={() => closePicker()}>Đóng lịch</button></div>
    </section>}
  </div>;
}
