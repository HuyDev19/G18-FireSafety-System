import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Building2, ChevronDown, Loader2, RotateCcw, Search } from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { FacilitiesApiError, getFacilities, isFacilitiesRequestCanceled } from '../facilities/facilities.api';
import type { FacilityListItem } from '../facilities/facilities.types';

type FacilityOption = Pick<FacilityListItem, 'id' | 'code' | 'name'>;
type Resource = {
  status: 'loading' | 'success' | 'error';
  data: FacilityOption[];
  total: number;
  error: FacilitiesApiError | null;
};

function normalize(value: string) { return value.trim().normalize('NFC'); }

export function EquipmentFacilityFilter({
  value,
  onChange,
  required = false,
  invalid = false,
  describedBy,
}: {
  value: FacilityOption | null;
  onChange: (facility: FacilityOption | null) => void;
  required?: boolean;
  invalid?: boolean;
  describedBy?: string;
}) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.token);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const [attempt, setAttempt] = useState(0);
  const [resource, setResource] = useState<{
    search: string;
    user: typeof user;
    token: typeof token;
    attempt: number;
    result: Resource;
  } | null>(null);
  const current = resource?.search === debouncedSearch && resource.user === user
    && resource.token === token && resource.attempt === attempt ? resource.result : null;

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(normalize(search)), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => { setActiveIndex(-1); }, [debouncedSearch, open]);

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!open || !menu) return;
    if (typeof menu.showPopover === 'function') {
      menu.setAttribute('popover', 'manual');
      menu.showPopover();
    }

    const position = () => {
      const anchor = rootRef.current?.querySelector<HTMLElement>('.equipments-facility-control');
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const viewport = window.visualViewport;
      const top = viewport?.offsetTop ?? 0;
      const left = viewport?.offsetLeft ?? 0;
      const width = Math.min(document.documentElement.clientWidth, viewport?.width ?? window.innerWidth);
      const height = viewport?.height ?? window.innerHeight;
      const clip = anchor.closest('.equipment-dialog-body')?.getBoundingClientRect();
      const visibleTop = Math.max(top, clip?.top ?? top);
      const visibleBottom = Math.min(top + height, clip?.bottom ?? top + height);
      if (rect.bottom <= visibleTop || rect.top >= visibleBottom) {
        setOpen(false);
        return;
      }

      const below = Math.max(0, visibleBottom - rect.bottom - 8);
      const above = Math.max(0, rect.top - visibleTop - 8);
      const opensBelow = below >= menu.getBoundingClientRect().height || below >= above;
      menu.style.width = `${Math.min(rect.width, width - 24)}px`;
      menu.style.maxHeight = `${Math.max(1, opensBelow ? below : above)}px`;
      const bounds = menu.getBoundingClientRect();
      menu.style.left = `${Math.max(left + 12, Math.min(rect.left, left + width - bounds.width - 12))}px`;
      menu.style.top = `${opensBelow ? rect.bottom + 4 : Math.max(visibleTop + 8, rect.top - bounds.height - 4)}px`;
      menu.style.visibility = 'visible';
    };

    menu.style.visibility = 'hidden';
    position();
    const reposition = (event: Event) => {
      if (!(event.target instanceof Node) || !menu.contains(event.target)) position();
    };
    const resizeObserver = new ResizeObserver(position);
    resizeObserver.observe(menu);
    if (rootRef.current) resizeObserver.observe(rootRef.current);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', reposition, true);
    window.visualViewport?.addEventListener('resize', position);
    window.visualViewport?.addEventListener('scroll', position);
    return () => {
      resizeObserver.disconnect();
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', reposition, true);
      window.visualViewport?.removeEventListener('resize', position);
      window.visualViewport?.removeEventListener('scroll', position);
      if (typeof menu.hidePopover === 'function' && menu.matches(':popover-open')) menu.hidePopover();
    };
  }, [open, current]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    let active = true;
    const current = () => active && !controller.signal.aborted
      && useAuthStore.getState().user === user && useAuthStore.getState().token === token;
    const unsubscribe = useAuthStore.subscribe((session) => {
      if (session.user !== user || session.token !== token) controller.abort();
    });
    const commit = (result: Resource) => {
      if (current()) setResource({ search: debouncedSearch, user, token, attempt, result });
    };

    commit({ status: 'loading', data: [], total: 0, error: null });
    void getFacilities({ page: 1, limit: 10, search: debouncedSearch }, controller.signal).then(
      (page) => commit({
        status: 'success',
        data: page.data.map(({ id: facilityId, code, name }) => ({ id: facilityId, code, name })),
        total: page.meta.total,
        error: null,
      }),
      (error: unknown) => {
        if (isFacilitiesRequestCanceled(error)) return;
        commit({
          status: 'error',
          data: [],
          total: 0,
          error: error instanceof FacilitiesApiError ? error : new FacilitiesApiError('UNKNOWN'),
        });
      },
    );
    return () => { active = false; unsubscribe(); controller.abort(); };
  }, [open, debouncedSearch, user, token, attempt]);

  useEffect(() => {
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, []);

  const isPending = normalize(search) !== debouncedSearch;
  const error = current?.error;
  const canRetry = error && !['UNAUTHORIZED', 'FORBIDDEN'].includes(error.code);

  function choose(facility: FacilityOption | null) {
    onChange(facility);
    setSearch('');
    setOpen(false);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    const options = current?.status === 'success' ? current.data : [];
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      if (options.length) setActiveIndex((index) => Math.min(options.length - 1, index + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      if (options.length) setActiveIndex((index) => index <= 0 ? options.length - 1 : index - 1);
    } else if (event.key === 'Enter' && open && options.length && activeIndex >= 0) {
      event.preventDefault();
      choose(options[activeIndex]);
    } else if (event.key === 'Enter' && open && options.length === 1) {
      event.preventDefault();
      choose(options[0]);
    }
  }

  return (
    <div className="equipments-field equipments-facility-field" ref={rootRef}>
      <label htmlFor={`${id}-input`}>Cơ sở{required && <> <span aria-hidden="true">*</span></>}</label>
      <div className={`equipments-facility-control${open ? ' is-open' : ''}`}>
        <Search size={18} strokeWidth={1.75} aria-hidden="true" />
        <input
          ref={inputRef}
          id={`${id}-input`}
          type="text"
          role="combobox"
          autoComplete="off"
          aria-autocomplete="list"
          aria-required={required || undefined}
          aria-invalid={invalid || undefined}
          aria-expanded={open}
          aria-controls={`${id}-options`}
          aria-activedescendant={open && activeIndex >= 0 ? `${id}-option-${activeIndex}` : undefined}
          aria-describedby={[`${id}-help`, describedBy].filter(Boolean).join(' ')}
          placeholder="Tìm theo tên hoặc mã cơ sở"
          value={open ? search : value ? `${value.name} (${value.code})` : ''}
          onFocus={() => {
            if (!open && value) setSearch(value.name);
            setOpen(true);
          }}
          onChange={(event) => {
            setSearch(event.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          onBlur={(event) => {
            if (!(event.relatedTarget instanceof Node) || !rootRef.current?.contains(event.relatedTarget)) setOpen(false);
          }}
        />
        {value && (
          <button type="button" className="equipments-facility-clear" onMouseDown={(event) => event.preventDefault()}
            onClick={() => { choose(null); inputRef.current?.focus(); }} aria-label="Xóa bộ lọc cơ sở">
            <RotateCcw size={15} aria-hidden="true" />
          </button>
        )}
        <button type="button" className="equipments-facility-toggle"
          onMouseDown={(event) => event.preventDefault()} onClick={() => {
            if (open) setOpen(false);
            else { setOpen(true); inputRef.current?.focus(); }
          }} aria-label={open ? 'Đóng danh sách cơ sở' : 'Mở danh sách cơ sở'} aria-expanded={open}>
          <ChevronDown size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
      <span id={`${id}-help`} className="equipments-sr-only">Nhập tên hoặc mã cơ sở, dùng phím mũi tên để mở danh sách, Enter để chọn cơ sở phù hợp.</span>
      {open && (
        <div ref={menuRef} className="equipments-facility-menu" style={{ position: 'fixed', visibility: 'hidden' }}>
          <div id={`${id}-options`} role="listbox" aria-label="Kết quả cơ sở">
            {isPending || !current || current.status === 'loading' ? (
              <p className="equipments-facility-message" role="status"><Loader2 size={16} aria-hidden="true" />Đang tìm cơ sở…</p>
            ) : error ? (
              <div className="equipments-facility-message is-error" role="alert">
                <span>{error.message}</span>
                {canRetry && <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => setAttempt((item) => item + 1)}>Thử lại</button>}
              </div>
            ) : current.data.length === 0 ? (
              <p className="equipments-facility-message">Không tìm thấy cơ sở phù hợp.</p>
            ) : (
              <>
                {current.data.map((facility, index) => (
                  <button type="button" role="option" aria-selected={value?.id === facility.id}
                    id={`${id}-option-${index}`} tabIndex={-1}
                    className={`equipments-facility-option${index === activeIndex ? ' is-active' : ''}`} key={facility.id}
                    onMouseDown={(event) => event.preventDefault()} onClick={() => choose(facility)}>
                    <Building2 size={17} aria-hidden="true" />
                    <span><strong>{facility.name}</strong><small>{facility.code}</small></span>
                  </button>
                ))}
                {current.total > current.data.length && (
                  <p className="equipments-facility-count">Hiển thị {current.data.length} trên {current.total}; nhập thêm từ khóa để thu hẹp.</p>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
