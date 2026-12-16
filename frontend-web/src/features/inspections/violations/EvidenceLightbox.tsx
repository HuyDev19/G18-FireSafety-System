import { useEffect, useId, useRef } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw, X } from 'lucide-react';
import { dateText, MODAL_SIZE_CLASS } from './Controls';
import type { Evidence } from './violations.types';

export function EvidenceLightbox({
  items,
  activeId,
  started,
  refreshing,
  broken,
  onSelect,
  onClose,
  onImageLoaded,
  onImageError,
  onManualReload,
}: {
  items: Evidence[];
  activeId: string;
  started: number;
  refreshing: boolean;
  broken: boolean;
  onSelect: (id: string) => void;
  onClose: () => void;
  onImageLoaded: (id: string) => void;
  onImageError: (id: string) => void;
  onManualReload: (id: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const index = items.findIndex(item => item.id === activeId);
  const current = index >= 0 ? items[index] : undefined;
  const hasPrev = index > 0;
  const hasNext = index >= 0 && index < items.length - 1;

  useEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement;
    const overflow = document.body.style.overflow;
    const ownsScrollLock = !document.querySelector('dialog[open]');
    element?.showModal();
    if (ownsScrollLock) document.body.style.overflow = 'hidden';
    return () => {
      element?.close();
      if (ownsScrollLock) document.body.style.overflow = overflow;
      if (trigger instanceof HTMLElement && trigger.isConnected) {
        trigger.focus({ preventScroll: true });
      }
    };
  }, []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (!current) return;
      if (event.key === 'ArrowLeft' && index > 0) {
        event.preventDefault();
        onSelect(items[index - 1].id);
      } else if (event.key === 'ArrowRight' && index < items.length - 1) {
        event.preventDefault();
        onSelect(items[index + 1].id);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [current, index, items, onSelect]);

  if (!current) return null;

  const localFile = /^https?:\/\/[^/]+\/api\/storage\/local\//i.test(current.presignedUrl);

  return (
    <dialog
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-label={`Xem ảnh lớn ${current.fileName}`}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.stopPropagation();
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) onClose();
      }}
      className={`m-auto max-w-none max-h-none overflow-hidden rounded-xl bg-slate-950 p-0 text-white shadow-2xl backdrop:bg-slate-950/85 open:flex open:flex-col ${MODAL_SIZE_CLASS}`}
    >
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-800 px-4 py-3 sm:px-6">
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="truncate text-sm font-semibold text-white sm:text-base" title={current.fileName}>
            {current.fileName}
          </h2>
          <p className="text-xs text-slate-300">
            Tải lên: {dateText(current.uploadedAt)}
            {items.length > 1 ? ` · Ảnh ${index + 1}/${items.length}` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng xem ảnh"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-slate-700 bg-slate-900 text-white hover:bg-slate-800"
        >
          <X aria-hidden="true" size={18} />
        </button>
      </header>

      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-slate-950 p-2 sm:p-4">
        {hasPrev && (
          <button
            type="button"
            aria-label="Ảnh trước"
            onClick={() => onSelect(items[index - 1].id)}
            className="absolute left-2 top-1/2 z-10 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-slate-700 bg-slate-900/85 text-white hover:bg-slate-800 sm:left-4 sm:h-11 sm:w-11"
          >
            <ChevronLeft aria-hidden="true" size={20} />
          </button>
        )}

        {broken ? (
          <div role="alert" className="space-y-3 rounded-lg border border-slate-800 bg-slate-900 p-6 text-center text-sm">
            <p className="text-slate-200">
              {refreshing ? 'Đang lấy liên kết ảnh mới…' : `Chưa tải được ảnh ${current.fileName}.`}
            </p>
            {!refreshing && (
              <button
                type="button"
                onClick={() => onManualReload(current.id)}
                className="inline-flex items-center gap-2 rounded-md border border-slate-600 bg-slate-800 px-3.5 py-2 text-sm font-semibold text-white hover:bg-slate-700"
              >
                <RefreshCw aria-hidden="true" size={15} />
                Tải lại ảnh
              </button>
            )}
          </div>
        ) : (
          <img
            key={`${current.id}-${started}`}
            src={current.presignedUrl}
            crossOrigin={localFile ? 'anonymous' : undefined}
            referrerPolicy="no-referrer"
            alt={current.fileName}
            onLoad={() => onImageLoaded(current.id)}
            onError={() => onImageError(current.id)}
            className="max-h-full max-w-full object-contain"
          />
        )}

        {hasNext && (
          <button
            type="button"
            aria-label="Ảnh tiếp theo"
            onClick={() => onSelect(items[index + 1].id)}
            className="absolute right-2 top-1/2 z-10 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-slate-700 bg-slate-900/85 text-white hover:bg-slate-800 sm:right-4 sm:h-11 sm:w-11"
          >
            <ChevronRight aria-hidden="true" size={20} />
          </button>
        )}

        {refreshing && !broken && (
          <p role="status" className="absolute bottom-3 rounded-full bg-slate-900/90 px-3 py-1 text-xs text-slate-200">
            Đang làm mới liên kết ảnh…
          </p>
        )}
      </div>

      {items.length > 1 && (
        <footer className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-800 px-4 py-2.5 text-xs text-slate-300 sm:px-6">
          <button
            type="button"
            disabled={!hasPrev}
            onClick={() => hasPrev && onSelect(items[index - 1].id)}
            className="inline-flex items-center gap-1 rounded border border-slate-700 px-3 py-1.5 font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft aria-hidden="true" size={14} />
            Ảnh trước
          </button>
          <span>Dùng phím ← / → để chuyển ảnh</span>
          <button
            type="button"
            disabled={!hasNext}
            onClick={() => hasNext && onSelect(items[index + 1].id)}
            className="inline-flex items-center gap-1 rounded border border-slate-700 px-3 py-1.5 font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Ảnh tiếp
            <ChevronRight aria-hidden="true" size={14} />
          </button>
        </footer>
      )}
    </dialog>
  );
}
