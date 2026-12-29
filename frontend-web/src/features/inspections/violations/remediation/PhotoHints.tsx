import { Info } from 'lucide-react';
import { photoHints } from './remediation.fields';
import type { RemediationGroupCode } from './remediation.groups';

export function PhotoHints({ group }: { group: RemediationGroupCode }) {
  return (
    <div className="flex items-start gap-1.5 text-xs text-slate-600 sm:text-sm">
      <Info aria-hidden="true" size={15} className="mt-0.5 shrink-0 text-slate-500" />
      <div>
        <p>Nên có các ảnh sau (không bắt buộc đủ):</p>
        <ul className="list-disc pl-4">
          {photoHints[group].map(hint => <li key={hint}>{hint}</li>)}
        </ul>
      </div>
    </div>
  );
}
