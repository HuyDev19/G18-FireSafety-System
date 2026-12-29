import { useId } from 'react';
import type { ReactNode } from 'react';

export interface ControlA11y {
  'aria-invalid': boolean;
  'aria-describedby': string | undefined;
}

/** Khung chung cho một ô nhập: nhãn, dấu bắt buộc, gợi ý và lỗi ngay dưới ô. */
export function FieldFrame({ label, required, hint, error, fullWidth = false, children }: {
  label: string;
  required: boolean;
  hint?: string;
  error?: string;
  fullWidth?: boolean;
  children: (a11y: ControlA11y) => ReactNode;
}) {
  const noteId = useId();
  return (
    <div className={`min-w-0 ${fullWidth ? 'md:col-span-2' : ''}`}>
      <label className="block font-medium text-slate-800">
        <span>
          {label}
          {required && <span aria-hidden="true" className="text-red-700"> *</span>}
        </span>
        {children({ 'aria-invalid': Boolean(error), 'aria-describedby': error || hint ? noteId : undefined })}
      </label>
      {(error || hint) && (
        <p id={noteId} className={`mt-1 text-xs ${error ? 'font-medium text-red-800' : 'text-slate-600'}`}>
          {error || hint}
        </p>
      )}
    </div>
  );
}
