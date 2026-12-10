import { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { FocusEvent, KeyboardEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import type { FacilitiesPagination, FacilityListItem } from '../facilities/facilities.types';
import { ModalFocusScopeContext } from './modalFocusScopeContext';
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
  const modalFocusScope = useContext(ModalFocusScopeContext);
  const modalFocusScopeId = modalFocusScope;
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
  useLayoutEffect(() => {
    if (!visible) return;

    const positionDropdown = () => {
      const anchor = container.current
        ?.querySelector('.users-facility-input')
        ?.getBoundingClientRect();
      const panel = results.current;
      if (!anchor || !panel) return;

      const margin = 8;
      const spaceBelow = Math.max(0, window.innerHeight - anchor.bottom - margin * 2);
      const spaceAbove = Math.max(0, anchor.top - margin * 2);
      const naturalHeight = Math.min(
        panel.scrollHeight || 280,
        320,
        window.innerHeight - margin * 2,
      );
      const opensBelow = spaceBelow >= naturalHeight || spaceBelow >= spaceAbove;
      const availableSpace = opensBelow ? spaceBelow : spaceAbove;
      const maxHeight = Math.max(1, Math.min(320, availableSpace));
      panel.style.maxHeight = `${maxHeight}px`;
      const height = Math.min(panel.getBoundingClientRect().height, maxHeight);
      const width = Math.min(anchor.width, window.innerWidth - margin * 2);
      const top = opensBelow
        ? anchor.bottom + margin
        : Math.max(margin, anchor.top - height - margin);
      const left = Math.min(
        Math.max(margin, anchor.left),
        window.innerWidth - margin - width,
      );

      Object.assign(panel.style, {
        top: `${top}px`,
        left: `${left}px`,
        width: `${width}px`,
        zIndex: '70',
        visibility: 'visible',
      });
    };

    positionDropdown();
    const scrollContainer = container.current?.closest('[role="dialog"]');
    const handleScroll = (event: Event) => {
      if (event.target === scrollContainer) positionDropdown();
    };
    document.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', positionDropdown);
    const resizeObserver = new ResizeObserver(positionDropdown);
    if (container.current) resizeObserver.observe(container.current);
    if (results.current) resizeObserver.observe(results.current);
    return () => {
      document.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', positionDropdown);
      resizeObserver.disconnect();
    };
  }, [
    visible,
    options.length,
    loading,
    error,
    page,
    pagination?.totalPages,
  ]);
  useEffect(() => {
    if (selected) {
      const refreshed = data?.data.find((facility) => facility.id === selected.id);
      if (refreshed?.ownerUserId) onSelect(null);
    }
  }, [data, selected, onSelect]);
  useEffect(() => {
    if (activeIndex >= 0) document.getElementById(`${id}-option-${activeIndex}`)?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, id]);
  const choose = (facility: FacilityListItem) => {
    if (disabled || facility.ownerUserId !== null || facility.status !== 'ACTIVE') return;
    onSelect(facility);
    setOpen(false);
    input.current?.focus();
  };
  const changePage = (nextPage: number) => {
    input.current?.focus();
    setPage(nextPage);
    setOpen(true);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape' && visible) {
      event.preventDefault(); event.stopPropagation(); setOpen(false);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault(); setOpen(true);
      setActiveIndex((current) => options.length ?
        Math.max(0, Math.min(options.length - 1, current + (event.key === 'ArrowDown' ? 1 : -1))) : -1);
    } else if (event.key === 'Enter' && visible) {
      event.preventDefault();
      if (options[activeIndex]) choose(options[activeIndex]);
    }
  };
  const handleDropdownKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      input.current?.focus();
    }
  };
  const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
    const target = event.relatedTarget;
    const inDropdownPortal =
      target instanceof Element &&
      Boolean(
        modalFocusScopeId &&
          target.closest(`[data-modal-portal="${modalFocusScopeId}"]`),
      );
    if (
      !container.current?.contains(target as Node | null) &&
      !inDropdownPortal
    ) {
      setOpen(false);
    }
  };
  return (
    <div className="users-facility-lookup form-label" ref={container} onBlur={handleBlur}>
      <label htmlFor="owner-facility-id">Cơ sở cấp tài khoản{required && <> <span className="text-red-700" aria-hidden="true">*</span></>}</label>
      <div className="users-facility-input">
        <input id="owner-facility-id" ref={input} role="combobox" className="field-control"
          aria-autocomplete="list" aria-required={required || undefined} aria-invalid={invalid || undefined}
          aria-expanded={visible} aria-controls={visible ? `${id}-list` : undefined}
          aria-activedescendant={visible && options[activeIndex] ? `${id}-option-${activeIndex}` : undefined}
          aria-describedby={[`${id}-selection`, `${id}-policy`, invalid ? `${id}-error` : ''].filter(Boolean).join(' ')} disabled={disabled}
          value={open ? search : selected?.name ?? search} placeholder="Tìm tên, mã hoặc địa chỉ cơ sở..."
          onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onKeyDown={onKeyDown}
          onChange={(event) => { setSearch(event.target.value); setPage(1); setOpen(true); }} />
        <button type="button" className={visible ? 'is-open' : undefined} aria-label={visible ? 'Đóng danh sách cơ sở' : 'Mở danh sách cơ sở'}
          aria-expanded={visible} disabled={disabled} onMouseDown={(event) => event.preventDefault()}
          onClick={() => { input.current?.focus(); setOpen(!visible); }}>
          <ChevronDown size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
      {invalid && <span id={`${id}-error`} role="alert" className="caption-copy mt-2 block font-medium text-red-700">Vui lòng chọn cơ sở chưa có tài khoản.</span>}
      {visible && createPortal(<div ref={results} data-modal-portal={modalFocusScopeId ?? undefined}
        className="users-facility-results"
        style={{ position: 'fixed', visibility: 'hidden' }}
        aria-busy={loading}
        onKeyDown={handleDropdownKeyDown}>
        <ul id={`${id}-list`} role="listbox" aria-label="Cơ sở đang hoạt động">
          {options.map((facility, index) => <li key={facility.id} id={`${id}-option-${index}`} role="option"
            aria-selected={selected?.id === facility.id} aria-disabled={facility.ownerUserId !== null}
            className={index === activeIndex ? 'is-active' : undefined}
            onMouseDown={(event) => event.preventDefault()} onClick={() => choose(facility)}>
            <span className="users-facility-name">{facility.name}</span>
            <span className="caption-copy">{facility.code} · {facility.address}</span>
            <span className="caption-copy">{facility.ownerUserId === null ? 'Chưa có tài khoản.' : 'Đã có tài khoản.'}</span>
          </li>)}
        </ul>
        <div role={error ? 'alert' : 'status'} className="caption-copy users-facility-status">
          {loading ? 'Đang tải danh sách cơ sở...' : error || (!options.length ? 'Không tìm thấy cơ sở phù hợp.' :
            `Trang ${data?.meta.page} / ${data?.meta.totalPages} · ${data?.meta.total} cơ sở`)}
        </div>
        {error && <button type="button" className="button-secondary" onClick={() => { input.current?.focus(); retry(); }}>Thử lại</button>}
        {pagination && pagination.totalPages > 1 && <div className="users-facility-pagination">
          <button type="button" className="button-secondary" disabled={page <= 1 || loading}
            onClick={() => changePage(page - 1)}>Trang trước</button>
          <button type="button" className="button-secondary" disabled={page >= pagination.totalPages || loading}
            onClick={() => changePage(page + 1)}>Trang sau</button>
        </div>}
      </div>, document.body)}
      <p id={`${id}-selection`} className="caption-copy users-facility-selection">
        {selected ? `Đã chọn: ${selected.name} (${selected.code})` : 'Chưa chọn cơ sở.'}
        {selected && <button type="button" disabled={disabled} className="button-secondary" onClick={() => onSelect(null)}>Bỏ chọn</button>}
      </p>
      <p id={`${id}-policy`} className="caption-copy">Chỉ cấp cho cơ sở chưa có tài khoản. Chưa hỗ trợ thay thế tài khoản đã liên kết.</p>
    </div>
  );
}
