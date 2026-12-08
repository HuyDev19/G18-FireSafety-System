import { isScheduleOverlayAnchorVisible } from './scheduleOverlayVisibility';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import type { ScheduleChoice } from './scheduleLookups.api';
import type { useScheduleLookups } from './useScheduleLookups';

interface Props {
  kind: 'facility' | 'inspector'; lookup: ReturnType<typeof useScheduleLookups>;
  selected: ScheduleChoice | null; onSelect: (value: ScheduleChoice | null) => void; error?: string; busy: boolean;
  open: boolean; onOpenChange: (open: boolean) => void;
}
export function ScheduleLookupField({ kind, lookup, selected, onSelect, error, busy, open, onOpenChange }: Props) {
  const label = kind === 'facility' ? 'cơ sở' : 'cán bộ', id = `create-${kind}`;
  const root = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null), popup = useRef<HTMLDivElement>(null);
  const positionPopup = useRef<() => void>(() => {});
  const [activeId, setActiveId] = useState<string | null>(null);
  const expanded = open && !busy, totalPages = lookup.data?.meta.totalPages ?? 0;
  const choices = lookup.data?.data ?? [], eligible = choices.filter((choice) => choice.eligible);
  const active = expanded ? eligible.find((choice) => choice.id === activeId) : undefined;
  useEffect(() => { setActiveId(null); }, [lookup.data, lookup.loading]);
  useEffect(() => { if (busy && open) onOpenChange(false); }, [busy, open, onOpenChange]);
  useEffect(() => {
    if (!expanded) return;
    const outside = (event: PointerEvent) => { if (event.target instanceof Node && !root.current?.contains(event.target)) onOpenChange(false); };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [expanded, onOpenChange]);
  useLayoutEffect(() => {
    const node = popup.current;
    if (!expanded || !node) return;
    const place = () => {
      if (input.current && !isScheduleOverlayAnchorVisible(input.current)) { onOpenChange(false); return; }
      const rect = input.current?.getBoundingClientRect();
      if (!rect) return;
      const viewportWidth = document.documentElement.clientWidth;
      const below = Math.max(0, window.innerHeight - rect.bottom - 16), above = Math.max(0, rect.top - 16);
      const down = below >= 200 || below >= above;
      node.style.width = `${Math.min(Math.max(rect.width, 280), viewportWidth - 24)}px`;
      node.style.maxHeight = `${Math.min(320, down ? below : above)}px`;
      node.style.left = `${Math.max(12, Math.min(rect.left, viewportWidth - node.getBoundingClientRect().width - 12))}px`;
      const height = node.getBoundingClientRect().height;
      node.style.top = `${down ? rect.bottom + 4 : Math.max(12, rect.top - height - 4)}px`;
    };
    // A popover stays in the modal DOM for its focus trap, while escaping scroll clipping.
    if (typeof node.showPopover === 'function') { node.setAttribute('popover', 'manual'); node.showPopover(); }
    positionPopup.current = place; place();
    const scroll = (event: Event) => { if (!(event.target instanceof Node) || !node.contains(event.target)) place(); };
    window.addEventListener('resize', place); window.addEventListener('scroll', scroll, true);
    return () => {
      window.removeEventListener('resize', place); window.removeEventListener('scroll', scroll, true);
      if (typeof node.hidePopover === 'function' && node.matches(':popover-open')) node.hidePopover();
      positionPopup.current = () => {};
    };
  }, [expanded]);
  useLayoutEffect(() => { positionPopup.current(); }, [lookup.data, lookup.loading, lookup.error, selected]);
  useLayoutEffect(() => {
    if (active) document.getElementById(`${id}-option-${active.id}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, id]);
  function choose(choice: ScheduleChoice) {
    if (busy || !choice.eligible) return;
    onSelect(choice); setActiveId(null); onOpenChange(false); input.current?.focus();
  }
  function changePage(page: number) { input.current?.focus(); setActiveId(null); lookup.changePage(page); }
  const describedBy = [kind === 'inspector' ? `${id}-help` : '', selected ? `${id}-selection` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined;
  return <div ref={root} className="schedules-field schedules-lookup" onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) { setActiveId(null); onOpenChange(false); }
  }} onKeyDown={(event) => {
    if (event.key === 'Escape' && expanded && !event.nativeEvent.isComposing) { event.preventDefault(); event.stopPropagation(); setActiveId(null); onOpenChange(false); input.current?.focus(); }
  }}>
    <label htmlFor={`${id}-search`}>{kind === 'facility' ? 'Cơ sở' : 'Cán bộ kiểm tra'} <span aria-hidden="true">*</span></label>
    <div className="schedules-lookup-control">
      <input ref={input} id={`${id}-search`} type="text" role="combobox" aria-autocomplete="list" autoComplete="off" disabled={busy}
        aria-required="true" aria-expanded={expanded} aria-controls={expanded ? `${id}-listbox` : undefined}
        aria-activedescendant={active ? `${id}-option-${active.id}` : undefined}
        value={expanded ? lookup.search : selected?.label ?? lookup.search} title={selected && !expanded ? selected.label : undefined} data-selected={!!selected && !expanded || undefined}
        placeholder={kind === 'facility' ? 'Tìm mã hoặc tên cơ sở' : 'Chọn cán bộ kiểm tra'}
        aria-invalid={!!error || undefined} aria-describedby={describedBy}
        onClick={() => onOpenChange(true)} onChange={(event) => { setActiveId(null); onOpenChange(true); lookup.changeSearch(event.target.value); }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && !event.altKey && !event.ctrlKey && !event.metaKey) {
            event.preventDefault(); onOpenChange(true);
            const index = eligible.findIndex((choice) => choice.id === activeId);
            const next = event.key === 'ArrowDown' ? Math.min(index + 1, eligible.length - 1) : index < 0 ? eligible.length - 1 : Math.max(0, index - 1);
            setActiveId(eligible[next]?.id ?? null);
          } else if (event.key === 'Enter' && expanded) { event.preventDefault(); if (active) choose(active); }
        }} />
      <div className="schedules-lookup-tools">
        {selected && <button type="button" disabled={busy} aria-label={`Bỏ chọn ${label}`} onClick={() => {
          onSelect(null); setActiveId(null); onOpenChange(false); input.current?.focus();
          if (lookup.search) lookup.changeSearch('');
        }}><X size={16} aria-hidden="true" /></button>}
        <button type="button" disabled={busy} aria-label={`${expanded ? 'Đóng' : 'Mở'} danh sách ${label}`} aria-expanded={expanded}
          onClick={() => { onOpenChange(!expanded); input.current?.focus(); }}><ChevronDown size={18} aria-hidden="true" /></button>
      </div>
    </div>
    {selected && <p className="schedules-lookup-selection" id={`${id}-selection`}><span className="schedules-visually-hidden">Mở danh sách để xem đầy đủ tên đã chọn. </span><span>{selected.description}</span></p>}
    {kind === 'inspector' && <p id={`${id}-help`} className="schedules-lookup-help">Chỉ chọn cán bộ đang hoạt động.</p>}
    {error && <p className="schedules-field-error" id={`${id}-error`}>{error}</p>}
    {expanded && <div ref={popup} className="schedules-lookup-popup">
      <div className="schedules-lookup-results" tabIndex={-1}>
        {selected && <p className="schedules-lookup-current">Đã chọn: <strong>{selected.label}</strong></p>}
        {lookup.loading ? <p role="status">Đang tìm {label}…</p>
          : lookup.error ? <div role="alert"><p>{lookup.error}</p><button type="button" className="schedules-button" onClick={() => { input.current?.focus(); lookup.retry(); }}>Thử lại {label}</button></div>
            : !choices.length ? <p role="status">Không tìm thấy {label} phù hợp.</p> : null}
      <ul id={`${id}-listbox`} role="listbox" tabIndex={-1} aria-label={`Kết quả tìm ${label}`} aria-busy={lookup.loading} className="schedules-lookup-list">
        {choices.map((choice) => <li key={choice.id} id={`${id}-option-${choice.id}`} role="option" className="schedules-lookup-option"
          aria-selected={choice.id === selected?.id} aria-disabled={!choice.eligible || undefined} data-active={active?.id === choice.id || undefined}
          onMouseDown={(event) => event.preventDefault()} onMouseEnter={() => { if (choice.eligible) setActiveId(choice.id); }} onClick={() => choose(choice)}>
          <strong>{choice.label}</strong><span>{choice.description}</span>{choice.id === selected?.id && <Check size={18} strokeWidth={1.75} aria-hidden="true" />}
        </li>)}
      </ul>
      </div>
      {!lookup.loading && !lookup.error && totalPages > 1 && <nav className="schedules-lookup-pagination" aria-label={`Phân trang ${label}`}>
        <button type="button" className="schedules-button" aria-label={`Trang ${label} trước`} disabled={lookup.page <= 1} onClick={() => changePage(lookup.page - 1)}>Trước</button>
        <span>Trang {lookup.page}/{totalPages}</span>
        <button type="button" className="schedules-button" aria-label={`Trang ${label} sau`} disabled={lookup.page >= totalPages} onClick={() => changePage(lookup.page + 1)}>Sau</button>
      </nav>}
      {!lookup.loading && !lookup.error && <span className="schedules-visually-hidden" role="status">{choices.length} kết quả trên trang {lookup.page}{totalPages > 1 ? ` trong ${totalPages} trang` : ''}. {kind === 'inspector' && choices.length > 0 && !eligible.length ? 'Trang này chưa có cán bộ đang hoạt động. Hãy xem trang tiếp theo nếu có.' : ''}</span>}
    </div>}
  </div>;
}
