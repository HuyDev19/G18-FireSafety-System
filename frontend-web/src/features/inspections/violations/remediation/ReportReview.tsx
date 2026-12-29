import { button } from '../Controls';
import { groupLabels } from './remediation.groups';
import type { RemediationGroupCode } from './remediation.groups';
import type { DetailRow } from './remediationData';
import { formatIsoDayToDisplay } from './remediationTypes';
import type { Declaration, ReportPhoto } from './remediationTypes';
import { Thumbnail } from './ReportPhotos';

export function DeclarationSummary({ data, group, rows }: {
  data: Declaration;
  /** null với bản khai cũ chưa có nhóm. */
  group: RemediationGroupCode | null;
  rows: DetailRow[];
}) {
  const fields = [
    ['Biện pháp đã thực hiện', data.measure],
    ['Ngày hoàn thành khắc phục', formatIsoDayToDisplay(data.completedOn)],
    ['Đơn vị hoặc người thực hiện', data.performer],
    ['Số chứng từ', data.documentNumber],
    ['Ghi chú thêm', data.remarks],
  ];

  return (
    <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3 text-sm">
      <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {fields
          .filter(([, v]) => v.trim())
          .map(([label, v]) => (
            <div key={label} className={label === 'Biện pháp đã thực hiện' || label === 'Ghi chú thêm' ? 'sm:col-span-2' : ''}>
              <dt className="text-xs font-semibold text-slate-600">{label}</dt>
              <dd className="mt-0.5 whitespace-pre-wrap break-words text-slate-900">{v}</dd>
            </div>
          ))}
      </dl>
      {rows.length > 0 && (
        <div className="space-y-2 border-t border-slate-200 pt-2">
          {group && <p className="font-semibold text-slate-900">{groupLabels[group]}</p>}
          <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {rows.map(row => (
              <div key={row.label} className={row.highlight ? 'rounded border border-amber-300 bg-amber-50 px-2 py-1' : ''}>
                <dt className="text-xs font-semibold text-slate-600">{row.label}</dt>
                <dd className={`mt-0.5 break-words text-slate-900 ${row.highlight ? 'text-base font-bold' : ''}`}>{row.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      {data.confirmed && (
        <p className="border-t border-slate-200 pt-2 text-xs text-slate-600">
          Chủ cơ sở đã xác nhận thông tin và hình ảnh là đúng sự thật.
        </p>
      )}
    </div>
  );
}

const states = {
  ready: 'Chưa gửi',
  sending: 'Đang gửi…',
  sent: 'Đã gửi',
  failed: 'Gửi chưa thành công',
} as const;

export function ReportReview({
  photos,
  busy,
  retry,
}: {
  photos: ReportPhoto[];
  busy: boolean;
  retry: (key: string) => void;
}) {
  return (
    <ol className="divide-y divide-slate-200 rounded-md border border-slate-200 bg-white text-sm">
      {photos.map((photo, i) => (
        <li key={photo.key} className="flex flex-wrap items-start gap-3 p-3">
          <Thumbnail file={photo.file} />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="truncate font-medium text-slate-900" title={photo.file.name}>
              {i + 1}. {photo.file.name}
            </p>
            {photo.caption && <p className="break-words text-slate-700">{photo.caption}</p>}
            <p
              aria-live="polite"
              className={
                photo.state === 'sent'
                  ? 'text-xs font-semibold text-emerald-700'
                  : photo.state === 'failed'
                    ? 'text-xs font-semibold text-red-700'
                    : 'text-xs text-slate-600'
              }
            >
              {states[photo.state]}
            </p>
            {photo.error && <p role="alert" className="text-xs text-red-800">{photo.error}</p>}
            {photo.state === 'failed' && (
              <button
                type="button"
                className={button}
                disabled={busy}
                onClick={() => retry(photo.key)}
                aria-label={`Thử lại ${photo.file.name}`}
              >
                Thử lại
              </button>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
