import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import {
  boundaryOptionIndex,
  nextOptionIndex,
  selectedOptionIndex,
  typeaheadOptionIndex,
} from './role2Select.helpers';
import type { Role2SelectOption } from './role2Select.helpers';
import './role2Select.css';

interface Role2SelectProps {
  id: string;
  label: string;
  value: string;
  options: readonly Role2SelectOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  placeholder?: string;
}

export function Role2Select({
  id,
  label,
  value,
  options,
  onChange,
  disabled = false,
  invalid = false,
  describedBy,
  placeholder = 'Chọn một mục',
}: Role2SelectProps) {
  const generatedId = useId();
  const triggerId = id || `role2-select-${generatedId}`;
  const listboxId = `${triggerId}-listbox`;
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const typeaheadRef = useRef('');
  const typeaheadTimerRef = useRef<number | null>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const selectedIndex = selectedOptionIndex(options, value);
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  function clearTypeahead() {
    typeaheadRef.current = '';
    if (typeaheadTimerRef.current !== null) window.clearTimeout(typeaheadTimerRef.current);
    typeaheadTimerRef.current = null;
  }

  function close(restoreFocus = false) {
    clearTypeahead();
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus({ preventScroll: true });
  }

  function openAt(index: number) {
    setActiveIndex(index);
    setOpen(true);
  }

  function choose(option: Role2SelectOption) {
    if (option.disabled) return;
    onChange(option.value);
    close(true);
  }

  useEffect(() => {
    if (disabled) close();
  }, [disabled]);

  useEffect(() => () => clearTypeahead(), []);

  useLayoutEffect(() => {
    const popup = popupRef.current;
    const trigger = triggerRef.current;
    const root = rootRef.current;
    if (!open || !popup || !trigger || !root) return;

    popup.setAttribute('data-open', 'true');
    popup.style.visibility = 'hidden';
    if (typeof popup.showPopover === 'function') {
      popup.setAttribute('popover', 'manual');
      if (!popup.matches(':popover-open')) popup.showPopover();
    }

    const position = () => {
      const rect = trigger.getBoundingClientRect();
      const viewport = window.visualViewport;
      const viewportTop = viewport?.offsetTop ?? 0;
      const viewportLeft = viewport?.offsetLeft ?? 0;
      const viewportWidth = Math.min(document.documentElement.clientWidth, viewport?.width ?? window.innerWidth);
      const viewportBottom = viewportTop + (viewport?.height ?? window.innerHeight);
      const clip = root.closest('.equipment-dialog-body')?.getBoundingClientRect();
      const visibleTop = Math.max(viewportTop, clip?.top ?? viewportTop);
      const visibleBottom = Math.min(viewportBottom, clip?.bottom ?? viewportBottom);
      const right = viewportLeft + viewportWidth;

      if (rect.bottom <= visibleTop || rect.top >= visibleBottom) {
        close();
        return;
      }

      const below = Math.max(0, visibleBottom - rect.bottom - 8);
      const above = Math.max(0, rect.top - visibleTop - 8);
      const naturalHeight = Math.min(popup.scrollHeight, 320);
      const opensBelow = below >= Math.min(naturalHeight, 240) || below >= above;
      popup.style.maxHeight = `${Math.max(1, Math.min(320, opensBelow ? below : above))}px`;
      popup.style.width = `${Math.max(1, Math.min(rect.width, right - viewportLeft - 24))}px`;
      const popupRect = popup.getBoundingClientRect();
      popup.style.left = `${Math.max(viewportLeft + 12, Math.min(rect.left, right - popupRect.width - 12))}px`;
      popup.style.top = `${opensBelow
        ? rect.bottom + 4
        : Math.max(visibleTop + 4, rect.top - popupRect.height - 4)}px`;
      popup.style.visibility = 'visible';
    };

    const handleScroll = (event: Event) => {
      if (event.target instanceof Node && popup.contains(event.target)) return;
      position();
    };
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(position);
    observer?.observe(popup);
    observer?.observe(root);
    position();
    window.addEventListener('resize', position);
    window.addEventListener('scroll', handleScroll, true);
    window.visualViewport?.addEventListener('resize', position);
    window.visualViewport?.addEventListener('scroll', position);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', handleScroll, true);
      window.visualViewport?.removeEventListener('resize', position);
      window.visualViewport?.removeEventListener('scroll', position);
      if (typeof popup.hidePopover === 'function' && popup.matches(':popover-open')) popup.hidePopover();
      popup.style.visibility = '';
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onOutsidePointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) close();
    };
    document.addEventListener('pointerdown', onOutsidePointer, true);
    return () => document.removeEventListener('pointerdown', onOutsidePointer, true);
  }, [open]);

  function typeahead(key: string) {
    const normalizedKey = key.toLocaleLowerCase('vi-VN');
    const previous = typeaheadRef.current;
    const previousChars = Array.from(previous);
    const isRepeatedKey = previousChars.length > 0
      && previousChars.every((character) => character.toLocaleLowerCase('vi-VN') === normalizedKey);
    const query = isRepeatedKey ? key : previous + key;
    typeaheadRef.current = query;
    if (typeaheadTimerRef.current !== null) window.clearTimeout(typeaheadTimerRef.current);
    typeaheadTimerRef.current = window.setTimeout(clearTypeahead, 700);
    const match = typeaheadOptionIndex(options, query, activeIndex);
    if (match >= 0) setActiveIndex(match);
    setOpen(true);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      close(true);
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      if (open) setActiveIndex((current) => nextOptionIndex(options, current, direction));
      else {
        const initial = selectedIndex >= 0
          ? selectedIndex
          : boundaryOptionIndex(options, direction);
        openAt(initial);
      }
      return;
    }
    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      setActiveIndex(boundaryOptionIndex(options, event.key === 'Home' ? 1 : -1));
      setOpen(true);
      return;
    }
    if (event.key === 'Enter' || event.key === ' ' && !typeaheadRef.current) {
      event.preventDefault();
      if (open) {
        const option = options[activeIndex];
        if (option) choose(option);
      } else {
        openAt(selectedIndex >= 0 ? selectedIndex : boundaryOptionIndex(options, 1));
      }
      return;
    }
    if (event.key.length === 1 && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      typeahead(event.key);
    }
  }

  return (
    <div className="role2-select" ref={rootRef}>
      <button
        id={triggerId}
        ref={triggerRef}
        type="button"
        className="role2-select__trigger"
        role="combobox"
        aria-labelledby={`${triggerId}-label ${triggerId}-value`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={open && activeIndex >= 0 ? `${listboxId}-option-${activeIndex}` : undefined}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        disabled={disabled}
        onClick={() => open ? close() : openAt(selectedIndex >= 0 ? selectedIndex : boundaryOptionIndex(options, 1))}
        onKeyDown={handleKeyDown}
        onBlur={(event) => {
          if (!(event.relatedTarget instanceof Node) || !rootRef.current?.contains(event.relatedTarget)) close();
        }}
      >
        <span id={`${triggerId}-label`} className="role2-select__visually-hidden">{label}</span>
        <span id={`${triggerId}-value`} className="role2-select__value">
          {selectedOption?.label ?? placeholder}
        </span>
        <span className="role2-select__indicator" aria-hidden="true">
          <ChevronDown size={18} strokeWidth={1.75} />
        </span>
      </button>
      <div
        ref={popupRef}
        id={listboxId}
        className="role2-select__popup"
        role="listbox"
        aria-label={`${label} — danh sách lựa chọn`}
        data-open={open ? 'true' : undefined}
      >
        {options.map((option, index) => (
          <div
            id={`${listboxId}-option-${index}`}
            key={option.value}
            className="role2-select__option"
            role="option"
            aria-selected={value === option.value}
            aria-disabled={option.disabled || undefined}
            data-active={index === activeIndex ? 'true' : undefined}
            onMouseDown={(event) => {
              if (event.button === 0) event.preventDefault();
            }}
            onPointerMove={() => {
              if (!option.disabled) setActiveIndex(index);
            }}
            onClick={() => choose(option)}
          >
            <span>{option.label}</span>
            {value === option.value && <Check size={16} strokeWidth={1.75} aria-hidden="true" />}
          </div>
        ))}
      </div>
    </div>
  );
}
