import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { Page } from './violations.types';
import { formatDateTimeDdMmYyyy } from './remediation/remediationTypes';

export const field =
  'mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-blue-700';
export const button =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50';
export const primary =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-md bg-[#0d3b6e] px-4 py-2 text-sm font-semibold text-white hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-50';

export const MODAL_SIZE_CLASS = 'w-[96vw] h-[92vh] lg:w-[85vw] lg:max-w-[1800px] lg:h-[85vh]';

export const dateText = (date: string) => formatDateTimeDdMmYyyy(date);

export function Modal({
  title,
  children,
  footer,
  size = 'default',
  onClose,
  busy = false,
}: {
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'default' | 'large';
  onClose: () => void;
  busy?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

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

  const sizeClass =
    size === 'large'
      ? `${MODAL_SIZE_CLASS} max-w-none max-h-none`
      : 'max-h-[90dvh] w-[min(46rem,95vw)]';

  return (
    <dialog
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.stopPropagation();
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (event.target === dialog.current && !busy) onClose();
      }}
      className={`m-auto overflow-hidden rounded-xl bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/65 open:flex open:flex-col ${sizeClass}`}
    >
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <h2 id={titleId} className="min-w-0 break-words text-lg font-bold text-[#0d3b6e]">
          {title}
        </h2>
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          aria-label="Đóng hộp thoại"
          className={button}
        >
          <X aria-hidden="true" size={17} />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="space-y-5">{children}</div>
      </div>
      {footer && (
        <footer className="shrink-0 border-t border-slate-200 bg-white px-4 py-3 sm:px-6">
          {footer}
        </footer>
      )}
    </dialog>
  );
}

export function LoadStatus({
  loading,
  error,
  retry,
}: {
  loading: boolean;
  error?: string;
  retry: () => void;
}) {
  if (loading) {
    return (
      <p role="status" className="p-3 text-sm text-slate-600">
        Đang tải dữ liệu…
      </p>
    );
  }
  if (error) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 rounded-md bg-red-50 p-3 text-sm text-red-800">
        {error}
        <button type="button" className={button} onClick={retry}>
          Thử lại
        </button>
      </div>
    );
  }
  return null;
}

export function Pagination({
  meta,
  onPage,
}: {
  meta: Page<unknown>['meta'];
  onPage: (n: number) => void;
}) {
  return (
    <nav aria-label="Phân trang" className="flex flex-wrap items-center justify-between gap-3 border-t py-3 text-sm text-slate-600">
      <span>
        {meta.total} kết quả{meta.totalPages > 0 && ` · Trang ${meta.page}/${meta.totalPages}`}
      </span>
      <div className="flex gap-2">
        <button type="button" className={button} disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)}>
          <ChevronLeft aria-hidden="true" size={16} />
          Trước
        </button>
        <button
          type="button"
          className={button}
          disabled={meta.page >= meta.totalPages}
          onClick={() => onPage(meta.page + 1)}
        >
          Sau
          <ChevronRight aria-hidden="true" size={16} />
        </button>
      </div>
    </nav>
  );
}
