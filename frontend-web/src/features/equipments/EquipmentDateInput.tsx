import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { EquipmentDatePicker } from './EquipmentDatePicker';
import {
  equipmentToday,
  formatEquipmentDateInput,
  maskEquipmentDateDigits,
  parseEquipmentDateInput,
  digitCount,
  caretAfterDigits,
} from './equipmentDates';

interface EquipmentDateInputProps {
  id: string;
  name: string;
  label: string;
  value: string;
  required?: boolean;
  invalid?: boolean;
  errorMessage?: string;
  describedBy?: string;
  onChange: (value: string) => void;
  onDraftValidityChange: (invalid: boolean) => void;
}

export function EquipmentDateInput({
  id,
  name,
  label,
  value,
  required,
  invalid,
  errorMessage,
  describedBy,
  onChange,
  onDraftValidityChange,
}: EquipmentDateInputProps) {
  const [draft, setDraft] = useState(() => formatEquipmentDateInput(value));
  const [touched, setTouched] = useState(false);
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const lastEmitted = useRef(value);
  const caret = useRef<number | null>(null);
  const beforeEdit = useRef<{ start: number; end: number } | null>(null);
  const parsed = parseEquipmentDateInput(draft);
  const empty = draft.trim() === '';
  const today = equipmentToday();
  const localError = touched && ((!empty && !parsed) || (required && empty));
  const localErrorMessage = !empty && !parsed
    ? /^\d{2}\/\d{2}\/\d{4}$/.test(draft.trim())
      ? 'Ngày không tồn tại. Vui lòng kiểm tra lại.'
      : 'Nhập đủ ngày, tháng và năm theo định dạng dd/mm/yyyy.'
    : 'Vui lòng nhập ngày theo định dạng dd/mm/yyyy.';
  const visibleError = invalid ? errorMessage ?? localErrorMessage : localError ? localErrorMessage : undefined;

  useEffect(() => {
    if (value === lastEmitted.current) return;
    lastEmitted.current = value;
    setDraft(formatEquipmentDateInput(value));
    setTouched(false);
    setOpen(false);
    onDraftValidityChange(false);
  }, [value, onDraftValidityChange]);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node) || rootRef.current?.contains(target)) return;
      const restoreFocus = rootRef.current?.contains(document.activeElement)
        && !(target instanceof Element && target.closest('button, input, select, textarea, a[href], [tabindex]'));
      setTouched(true);
      setOpen(false);
      if (restoreFocus) inputRef.current?.focus({ preventScroll: true });
    };
    document.addEventListener('pointerdown', closeOutside, true);
    return () => document.removeEventListener('pointerdown', closeOutside, true);
  }, [open]);

  useLayoutEffect(() => {
    const position = caret.current;
    const input = inputRef.current;
    caret.current = null;
    if (position !== null && input && input === document.activeElement) input.setSelectionRange(position, position);
  });

  function emit(day: string) {
    lastEmitted.current = day;
    onDraftValidityChange(false);
    onChange(day);
  }

  function changeDraft(next: string, position: number) {
    caret.current = next === draft ? null : position;
    if (inputRef.current) {
      inputRef.current.value = next;
      inputRef.current.setSelectionRange(position, position);
    }
    setDraft(next);
    setTouched(false);
    const day = parseEquipmentDateInput(next);
    const isEmpty = next.trim() === '';
    onDraftValidityChange(!isEmpty && !day);
    if (day || isEmpty) emit(day ?? '');
  }

  function erase(start: number, end: number, backwards: boolean) {
    const digits = draft.replace(/\D/g, '');
    let first = digitCount(draft.slice(0, start));
    let last = digitCount(draft.slice(0, end));
    if (start === end) {
      if (backwards) first = Math.max(0, first - 1);
      else last = Math.min(digits.length, last + 1);
    }
    const next = maskEquipmentDateDigits(digits.slice(0, first) + digits.slice(last));
    changeDraft(next, caretAfterDigits(next, first, false));
  }

  function handleInputChange(node: HTMLInputElement, inputType: string) {
    const raw = node.value;
    const position = node.selectionStart ?? raw.length;
    const digits = raw.replace(/\D/g, '');
    if (/[^\d/]/.test(raw) || digits.length > 8) {
      node.value = draft;
      const restore = beforeEdit.current?.start ?? Math.max(0, position - 1);
      node.setSelectionRange(restore, beforeEdit.current?.end ?? restore);
    } else if (inputType.startsWith('delete') && digits === draft.replace(/\D/g, '') && raw.length < draft.length) {
      const backwards = inputType.endsWith('Backward');
      const start = beforeEdit.current?.start ?? position + (backwards ? 1 : 0);
      const end = beforeEdit.current?.end ?? start;
      erase(start, end, backwards);
    } else {
      const next = maskEquipmentDateDigits(digits);
      changeDraft(next, caretAfterDigits(next, digitCount(raw.slice(0, position)), !inputType.startsWith('delete')));
    }
    beforeEdit.current = null;
  }

  function closePicker(restoreFocus = true) {
    setOpen(false);
    if (restoreFocus) inputRef.current?.focus({ preventScroll: true });
  }

  function choose(day: string) {
    setDraft(formatEquipmentDateInput(day));
    setTouched(false);
    emit(day);
    closePicker();
  }

  function openPicker() {
    setOpen(true);
  }

  return (
    <div ref={rootRef} className="equipment-date-field" onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
        setTouched(true);
        closePicker(false);
      }
    }} onKeyDown={(event) => {
      if (event.key === 'Escape' && open) {
        event.preventDefault();
        event.stopPropagation();
        closePicker();
      }
    }}>
      <div className="equipment-date-control">
        <input ref={inputRef} id={id} name={name} type="text" inputMode="numeric" placeholder="dd/mm/yyyy"
          autoComplete="off" spellCheck={false} value={draft} required={required}
          aria-invalid={localError || invalid || undefined}
          aria-describedby={[`${id}-format`, visibleError ? `${id}-error` : describedBy].filter(Boolean).join(' ')}
          aria-controls={open ? `${id}-picker` : undefined}
          onBeforeInput={(event) => {
            beforeEdit.current = {
              start: event.currentTarget.selectionStart ?? 0,
              end: event.currentTarget.selectionEnd ?? 0,
            };
          }}
          onChange={(event) => handleInputChange(event.currentTarget, (event.nativeEvent as InputEvent).inputType ?? '')}
          onPaste={(event) => {
            event.preventDefault();
            const text = event.clipboardData.getData('text').trim();
            if (!/^[\d/]+$/.test(text)) return;
            const node = event.currentTarget;
            const start = digitCount(draft.slice(0, node.selectionStart ?? 0));
            const end = digitCount(draft.slice(0, node.selectionEnd ?? 0));
            const digits = draft.replace(/\D/g, '');
            const inserted = text.replace(/\D/g, '');
            const nextDigits = digits.slice(0, start) + inserted + digits.slice(end);
            if (nextDigits.length > 8) return;
            const next = maskEquipmentDateDigits(nextDigits);
            changeDraft(next, caretAfterDigits(next, start + inserted.length));
          }}
          onKeyDown={(event) => {
            const node = event.currentTarget;
            const start = node.selectionStart ?? 0;
            const end = node.selectionEnd ?? start;
            beforeEdit.current = /^\d$/.test(event.key) ? { start, end } : null;
            if (event.altKey && event.key === 'ArrowDown') {
              event.preventDefault();
              openPicker();
              return;
            }
            if (!event.ctrlKey && !event.metaKey && !event.altKey && !event.nativeEvent.isComposing) {
              if (event.key === 'Backspace' || event.key === 'Delete') {
                event.preventDefault();
                erase(start, end, event.key === 'Backspace');
              } else if (event.key === '/') {
                event.preventDefault();
                if (start === end) {
                  const next = start + (draft[start] === '/' ? 1 : 0);
                  node.setSelectionRange(next, next);
                }
              } else if (event.key === 'Enter') setTouched(true);
            }
          }}
        />
        <button type="button" className="equipment-date-trigger" aria-label={`Chọn ${label.toLocaleLowerCase('vi-VN')} bằng lịch`}
          aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? `${id}-picker` : undefined}
          onClick={() => open ? closePicker() : openPicker()}>
          <CalendarDays size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
      <span id={`${id}-format`} className="equipments-sr-only">
        Nhập ngày theo định dạng ngày/tháng/năm. Dùng Alt và mũi tên xuống để mở lịch.
      </span>
      {visibleError && <span id={`${id}-error`} className="equipment-field-error" role="alert">{visibleError}</span>}
      {open && <EquipmentDatePicker id={id} label={label} initialDay={parsed ?? today} anchorRef={inputRef}
        onChoose={choose} onClose={() => closePicker()} />}
    </div>
  );
}
