import { useEffect, useId, useRef, useState } from 'react';
import type { FocusEvent, KeyboardEvent } from 'react';
import { ChevronDown, X } from 'lucide-react';
import type { FacilitiesPagination, FacilityListItem } from '../facilities/facilities.types';
import { useProvisionFacilities } from './useProvisionFacilities';

export function ProvisionFacilityLookup({ selected, onSelect, disabled, required = false, invalid = false }: {
  selected: FacilityListItem | null;
  onSelect: (facility: FacilityListItem | null) => void;
  disabled: boolean;
  required?: boolean;
  invalid?: boolean;
}) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const id = useId();
  const { data, error, loading, retry } = useProvisionFacilities(search, page);
  const previousPagination = useRef<FacilitiesPagination | undefined>();
  if (data) previousPagination.current = data.meta;
  const pagination = data?.meta ?? previousPagination.current;
  const options = data?.data ?? [];
  const visible = open && !disabled;
  useEffect(() => { setActiveIndex(-1); }, [data, search, page]);
  useEffect(() => {
    if (!visible) return;
    const outside = (event: PointerEvent) => {
      if (!(event.target instanceof Node) || container.current?.contains(event.target)) return;
      if (results.current?.contains(document.activeElement) &&
          !(event.target instanceof Element && event.target.closest('button, input, select, textarea, a[href], [tabindex]'))) {
        input.current?.focus({ preventScroll: true });
      }
      setOpen(false);
      setActiveIndex(-1);
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [visible]);
  useEffect(() => {
    if (selected) {
      const refreshed = data?.data.find((facility) => facility.id === selected.id);
      if (refreshed?.ownerUserId) onSelect(null);
    }
  }, [data, selected, onSelect]);
  useEffect(() => {
    const option = document.getElementById(`${id}-option-${activeIndex}`);
    const list = results.current?.querySelector('ul');
    if (!option || !list) return;
    const bounds = list.getBoundingClientRect(), item = option.getBoundingClientRect();
    if (item.top < bounds.top) list.scrollTop -= bounds.top - item.top;
    else if (item.bottom > bounds.bottom) list.scrollTop += item.bottom - bounds.bottom;
  }, [activeIndex, id]);
  const choose = (facility: FacilityListItem) => {
    if (disabled || facility.ownerUserId !== null || facility.status !== 'ACTIVE') return;
    onSelect(facility);
    input.current?.focus({ preventScroll: true });
    setOpen(false);
  };
  const changePage = (nextPage: number) => {
    input.current?.focus({ preventScroll: true });
    setPage(nextPage);
    setOpen(true);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault(); setOpen(true);
      setActiveIndex((current) => options.length ?
        Math.max(0, Math.min(options.length - 1, current + (event.key === 'ArrowDown' ? 1 : -1))) : -1);
    } else if (event.key === 'Enter' && visible) {
      event.preventDefault();
      if (options[activeIndex]) choose(options[activeIndex]);
    }
  };
  const handleDropdownKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' && visible) {
      event.preventDefault();
      event.stopPropagation();
      input.current?.focus({ preventScroll: true });
      setOpen(false);
      setActiveIndex(-1);
    }
  };
  const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!container.current?.contains(event.relatedTarget as Node | null)) {
      setOpen(false);
      setActiveIndex(-1);
    }
  };

  return (
    <div className="users-facility-lookup form-label" ref={container} onBlur={handleBlur} onKeyDown={handleDropdownKeyDown}>
      <label htmlFor="owner-facility-id">Cơ sở{required && <> <span className="text-red-700" aria-hidden="true">*</span></>}</label>
      <div className="users-facility-input">
        <div className="users-facility-value">
          <input id="owner-facility-id" ref={input} role="combobox" className="field-control"
            aria-autocomplete="list" aria-required={required || undefined} aria-invalid={invalid || undefined}
            aria-expanded={visible} aria-controls={visible ? `${id}-list` : undefined}
            aria-activedescendant={visible && options[activeIndex] ? `${id}-option-${activeIndex}` : undefined}
            aria-describedby={[selected ? `${id}-selection` : '', invalid ? `${id}-error` : `${id}-policy`].filter(Boolean).join(' ')} disabled={disabled}
            value={open ? search : selected?.name ?? search} title={selected?.name} placeholder="Tìm tên, mã hoặc địa chỉ cơ sở..."
            onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onKeyDown={onKeyDown}
            onChange={(event) => { setSearch(event.target.value); setPage(1); setOpen(true); }} />
          {selected && <span id={`${id}-selection`} className="users-facility-code">Mã cơ sở: {selected.code}</span>}
        </div>
        {selected && <button type="button" disabled={disabled} aria-label="Bỏ chọn cơ sở" title="Bỏ chọn cơ sở"
          onMouseDown={(event) => event.preventDefault()} onClick={() => {
            input.current?.focus({ preventScroll: true }); onSelect(null); setOpen(false);
          }}><X size={18} strokeWidth={1.75} aria-hidden="true" /></button>}
        <button type="button" className={visible ? 'is-open' : undefined} aria-label={visible ? 'Đóng danh sách cơ sở' : 'Mở danh sách cơ sở'}
          aria-expanded={visible} disabled={disabled} onMouseDown={(event) => event.preventDefault()}
          onClick={() => { input.current?.focus({ preventScroll: true }); setOpen(!visible); }}>
          <ChevronDown size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
      {invalid && <span id={`${id}-error`} role="alert" className="caption-copy mt-2 block font-medium text-red-700">Vui lòng chọn cơ sở.</span>}
      {visible && <div ref={results} className="users-facility-results" aria-busy={loading}>
        <ul id={`${id}-list`} role="listbox" aria-label="Cơ sở đang hoạt động">
          {options.map((facility, index) => <li key={facility.id} id={`${id}-option-${index}`} role="option"
            aria-selected={selected?.id === facility.id} aria-disabled={facility.ownerUserId !== null || facility.status !== 'ACTIVE'}
            className={index === activeIndex ? 'is-active' : undefined}
            onMouseDown={(event) => event.preventDefault()} onClick={() => choose(facility)}>
            <span className="users-facility-name">{facility.name}</span>
            <span className="caption-copy">{facility.code} · {facility.address}</span>
            <span className={`caption-copy users-facility-account-status ${facility.ownerUserId === null ? 'is-unlinked' : 'is-linked'}`}>
              {facility.ownerUserId === null ? 'Chưa có tài khoản.' : 'Đã có tài khoản.'}
            </span>
          </li>)}
        </ul>
        <div role={error ? 'alert' : 'status'} className="caption-copy users-facility-status">
          {loading ? 'Đang tải danh sách cơ sở...' : error || (!options.length ? 'Không tìm thấy cơ sở phù hợp.' :
            (data && data.meta.totalPages > 1 ? `Trang ${data.meta.page} / ${data.meta.totalPages} · ${data.meta.total} cơ sở` : `${data?.meta.total} cơ sở`))}
        </div>
        {error && <button type="button" className="button-secondary" onClick={() => { input.current?.focus({ preventScroll: true }); retry(); }}>Thử lại</button>}
        {pagination && pagination.totalPages > 1 && <div className="users-facility-pagination">
          <button type="button" className="button-secondary" disabled={page <= 1 || loading}
            onClick={() => changePage(page - 1)}>Trang trước</button>
          <button type="button" className="button-secondary" disabled={page >= pagination.totalPages || loading}
            onClick={() => changePage(page + 1)}>Trang sau</button>
        </div>}
      </div>}
      {!invalid && <p id={`${id}-policy`} className="caption-copy">Chỉ chọn cơ sở chưa có tài khoản.</p>}
    </div>
  );
}
