import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';

interface FacilitiesExcelDialogShellProps {
  expanded?: boolean;
  title: string;
  description: string;
  canClose: boolean;
  busy: boolean;
  onClose: () => void;
  children: ReactNode;
  footer: ReactNode;
}

export function FacilitiesExcelDialogShell({
  expanded = false,
  title,
  description,
  canClose,
  busy,
  onClose,
  children,
  footer,
}: FacilitiesExcelDialogShellProps) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const canCloseRef = useRef(canClose);
  onCloseRef.current = onClose;
  canCloseRef.current = canClose;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const body = document.body;
    const root = document.documentElement;
    const scrollY = window.scrollY;
    const previousBody = {
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
      overflow: body.style.overflow,
      paddingRight: body.style.paddingRight,
    };
    const previousRootOverflow = root.style.overflow;
    const scrollbarWidth = window.innerWidth - root.clientWidth;
    const paddingRight = Number.parseFloat(window.getComputedStyle(body).paddingRight) || 0;
    root.style.overflow = 'hidden';
    body.style.position = 'fixed';
    body.style.top = `-${scrollY}px`;
    body.style.left = '0';
    body.style.right = '0';
    body.style.width = '100%';
    body.style.overflow = 'hidden';
    if (scrollbarWidth > 0) body.style.paddingRight = `${paddingRight + scrollbarWidth}px`;

    const focusable = () => Array.from(dialog.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
    ));
    (dialog.querySelector<HTMLElement>('[data-dialog-autofocus]') ?? focusable()[0] ?? dialog).focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (canCloseRef.current) {
          event.preventDefault();
          onCloseRef.current();
        }
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusable();
      if (items.length === 0) {
        event.preventDefault();
        dialog.focus();
      } else if (event.shiftKey && document.activeElement === items[0]) {
        event.preventDefault();
        items[items.length - 1].focus();
      } else if (!event.shiftKey && document.activeElement === items[items.length - 1]) {
        event.preventDefault();
        items[0].focus();
      }
    };
    const onFocusIn = (event: FocusEvent) => {
      if (event.target instanceof Node && dialog.contains(event.target)) return;
      (focusable()[0] ?? dialog).focus();
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('focusin', onFocusIn);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('focusin', onFocusIn);
      root.style.overflow = previousRootOverflow;
      body.style.position = previousBody.position;
      body.style.top = previousBody.top;
      body.style.left = previousBody.left;
      body.style.right = previousBody.right;
      body.style.width = previousBody.width;
      body.style.overflow = previousBody.overflow;
      body.style.paddingRight = previousBody.paddingRight;
      previousFocusRef.current?.focus();
      if (window.scrollY !== scrollY) window.scrollTo(0, scrollY);
    };
  }, []);

  useEffect(() => {
    const body = dialogRef.current?.querySelector<HTMLElement>('.fac-excel-body');
    if (body) body.scrollTop = 0;
  }, [expanded]);

  return (
    <div className="fac-excel-overlay" role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && canCloseRef.current) onCloseRef.current();
      }}>
      <div ref={dialogRef} className={`fac-excel-dialog${expanded ? ' fac-excel-dialog-preview' : ''}`} role="dialog" aria-modal="true"
        aria-labelledby={titleId} aria-describedby={descriptionId} aria-busy={busy} tabIndex={-1}>
        <header className="fac-excel-header">
          <div>
            <h2 id={titleId}>{title}</h2>
            <p id={descriptionId}>{description}</p>
          </div>
          <button type="button" className="fac-excel-icon-button" onClick={onClose} disabled={!canClose}
            aria-label="Đóng hộp thoại"><X size={18} strokeWidth={1.75} aria-hidden="true" /></button>
        </header>
        <div className="fac-excel-body">{children}</div>
        <footer className="fac-excel-footer">{footer}</footer>
      </div>
    </div>
  );
}
