import { useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, RefObject } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { equipmentToday, shiftEquipmentDay, shiftEquipmentMonth } from './equipmentDates';

interface EquipmentDatePickerProps {
  id: string;
  label: string;
  initialDay: string;
  anchorRef: RefObject<HTMLInputElement>;
  onChoose: (day: string) => void;
  onClose: () => void;
}

const monthFormat = new Intl.DateTimeFormat('vi-VN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dateLabel = new Intl.DateTimeFormat('vi-VN', {
  weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
});

export function EquipmentDatePicker({ id, label, initialDay, anchorRef, onChoose, onClose }: EquipmentDatePickerProps) {
  const [activeDay, setActiveDay] = useState(initialDay);
  const pickerRef = useRef<HTMLElement>(null);
  const gridRef = useRef<HTMLTableElement>(null);
  const focusDay = useRef(true);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const today = equipmentToday();
  const monthKey = activeDay.slice(0, 7);
  const firstDay = `${monthKey}-01`;
  const firstDate = new Date(`${firstDay}T00:00:00Z`);
  const offset = (firstDate.getUTCDay() + 6) % 7;
  const lastDate = new Date(firstDate);
  lastDate.setUTCMonth(lastDate.getUTCMonth() + 1, 0);
  const cells = Array.from({ length: Math.ceil((offset + lastDate.getUTCDate()) / 7) * 7 }, (_, index) => {
    const day = index - offset + 1;
    return day > 0 && day <= lastDate.getUTCDate()
      ? `${monthKey}-${String(day).padStart(2, '0')}`
      : null;
  });

  useLayoutEffect(() => {
    const node = pickerRef.current;
    if (!node) return;
    if (typeof node.showPopover === 'function') {
      node.setAttribute('popover', 'manual');
      node.showPopover();
    }
    const place = () => {
      const anchorElement = anchorRef.current;
      if (!anchorElement) return;
      const anchor = anchorElement.getBoundingClientRect();
      const viewport = window.visualViewport;
      const top = viewport?.offsetTop ?? 0;
      const left = viewport?.offsetLeft ?? 0;
      const width = Math.min(document.documentElement.clientWidth, viewport?.width ?? window.innerWidth);
      const height = viewport?.height ?? window.innerHeight;
      const clip = anchorElement.closest('.equipment-dialog-body')?.getBoundingClientRect();
      const visibleTop = Math.max(top, clip?.top ?? top);
      const visibleBottom = Math.min(top + height, clip?.bottom ?? top + height);
      if (anchor.bottom <= visibleTop || anchor.top >= visibleBottom) {
        onCloseRef.current();
        return;
      }
      const below = Math.max(0, visibleBottom - anchor.bottom - 8);
      const above = Math.max(0, anchor.top - visibleTop - 8);
      const down = below >= node.getBoundingClientRect().height || below >= above;
      node.style.width = `${Math.min(352, Math.max(280, anchor.width), Math.max(0, width - 24))}px`;
      node.style.maxHeight = `${Math.max(1, down ? below : above)}px`;
      const bounds = node.getBoundingClientRect();
      node.style.left = `${Math.max(left + 12, Math.min(anchor.left, left + width - bounds.width - 12))}px`;
      node.style.top = `${down ? anchor.bottom + 4 : Math.max(visibleTop + 8, anchor.top - bounds.height - 4)}px`;
      node.style.visibility = 'visible';
    };
    node.style.visibility = 'hidden';
    place();
    const reposition = (event: Event) => {
      if (!(event.target instanceof Node) || !node.contains(event.target)) place();
    };
    const observer = new ResizeObserver(place);
    observer.observe(node);
    if (anchorRef.current) observer.observe(anchorRef.current);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', reposition, true);
    window.visualViewport?.addEventListener('resize', place);
    window.visualViewport?.addEventListener('scroll', place);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', reposition, true);
      window.visualViewport?.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('scroll', place);
      if (typeof node.hidePopover === 'function' && node.matches(':popover-open')) node.hidePopover();
    };
  }, [anchorRef]);

  useLayoutEffect(() => {
    if (!focusDay.current) return;
    gridRef.current?.querySelector<HTMLButtonElement>('[tabindex="0"]')?.focus({ preventScroll: true });
    focusDay.current = false;
  }, [activeDay]);

  function move(day: string) {
    focusDay.current = true;
    setActiveDay(day);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const weekday = (new Date(`${activeDay}T00:00:00Z`).getUTCDay() + 6) % 7;
    const offsets: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
      Home: -weekday,
      End: 6 - weekday,
    };
    if (event.key in offsets) {
      event.preventDefault();
      move(shiftEquipmentDay(activeDay, offsets[event.key]));
    } else if (event.key === 'PageUp' || event.key === 'PageDown') {
      event.preventDefault();
      move(shiftEquipmentMonth(activeDay, (event.key === 'PageUp' ? -1 : 1) * (event.shiftKey ? 12 : 1)));
    }
  }

  return (
    <section ref={pickerRef} id={`${id}-picker`} className="equipment-date-picker" role="dialog"
      aria-label={`Lịch chọn ${label.toLocaleLowerCase('vi-VN')}`} style={{ position: 'fixed', visibility: 'hidden' }}>
      <div className="equipment-date-picker-heading">
        <button type="button" aria-label="Tháng trước" disabled={monthKey === '0001-01'}
          onClick={() => setActiveDay(shiftEquipmentMonth(activeDay, -1))}>
          <ChevronLeft size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
        <strong id={`${id}-month`} aria-live="polite">{monthFormat.format(firstDate)}</strong>
        <button type="button" aria-label="Tháng sau" disabled={monthKey === '9999-12'}
          onClick={() => setActiveDay(shiftEquipmentMonth(activeDay, 1))}>
          <ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
      <table ref={gridRef} role="grid" aria-labelledby={`${id}-month`}>
        <thead><tr>{['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((name, index) => (
          <th key={name} scope="col" abbr={['Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy', 'Chủ nhật'][index]}>{name}</th>
        ))}</tr></thead>
        <tbody>{Array.from({ length: cells.length / 7 }, (_, row) => (
          <tr key={row}>{cells.slice(row * 7, row * 7 + 7).map((day, column) => (
            <td key={day ?? `empty-${column}`} aria-selected={day ? day === initialDay : undefined}>
              {day && <button type="button" tabIndex={day === activeDay ? 0 : -1}
                aria-label={dateLabel.format(new Date(`${day}T00:00:00Z`))}
                aria-current={day === today ? 'date' : undefined}
                onFocus={() => setActiveDay(day)} onKeyDown={handleKeyDown} onClick={() => onChoose(day)}>
                {Number(day.slice(8))}
              </button>}
            </td>
          ))}</tr>
        ))}</tbody>
      </table>
      <div className="equipment-date-picker-footer">
        <button type="button" onClick={() => onChoose(today)}>Hôm nay</button>
        <button type="button" onClick={onClose}>Đóng lịch</button>
      </div>
    </section>
  );
}
