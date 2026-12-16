import { button, primary } from '../Controls';
import type { Violation } from '../violations.types';
import { DeclarationFields } from './DeclarationFields';
import { buildRemediationNote, lengthHint, noteLimit } from './remediationNote';
import type { Declaration, ReportPhoto } from './remediationTypes';
import { maxPhotos, validateDeclaration } from './remediationTypes';
import { ReportPhotos } from './ReportPhotos';
import { DeclarationSummary, ReportReview } from './ReportReview';

export function RemediationWizardBody({
  violation,
  step,
  data,
  photos,
  error,
  uploadError = '',
  attempted,
  busy,
  hasPreviousDeclaration = false,
  maximum = maxPhotos,
  onStepChange,
  onDataChange,
  onPhotosChange,
  onErrorChange,
  onSend,
  onCancel,
}: {
  violation: Pick<Violation, 'id' | 'description' | 'severity' | 'legalBasis' | 'createdAt'>;
  step: 1 | 2 | 3;
  data: Declaration;
  photos: ReportPhoto[];
  error: string;
  uploadError?: string;
  attempted: boolean;
  busy: boolean;
  hasPreviousDeclaration?: boolean;
  maximum?: number;
  onStepChange: (next: 1 | 2 | 3) => void;
  onDataChange: (next: Declaration) => void;
  onPhotosChange: (next: ReportPhoto[]) => void;
  onErrorChange: (msg: string) => void;
  onSend: (onlyKey?: string) => void;
  onCancel?: () => void;
}) {
  const firstCaption = photos[0]?.caption.trim() ?? '';
  const firstNote = hasPreviousDeclaration ? firstCaption : buildRemediationNote(data, firstCaption);
  const over = !hasPreviousDeclaration && firstNote.length > noteLimit;

  function next() {
    const issue =
      step === 1 && !hasPreviousDeclaration
        ? validateDeclaration(data, violation.createdAt)
        : step === 2 && !photos.length
          ? 'Hãy chọn ít nhất một ảnh minh chứng.'
          : '';
    onErrorChange(issue);
    if (!issue && !over && step < 3) {
      onStepChange((step + 1) as 1 | 2 | 3);
    }
  }

  const titles = ['Khai báo khắc phục', 'Ảnh minh chứng', 'Xem lại và gửi'] as const;
  const canSendRemaining = photos.some(p => p.state === 'ready') && photos[0]?.state !== 'failed';
  const sentCount = photos.filter(p => p.state === 'sent').length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
        <p className="text-sm font-semibold text-[#0d3b6e]">
          Bước {step}/3 · {titles[step - 1]}
        </p>
        <ol className="flex items-center gap-1.5 text-xs text-slate-600" aria-label="Các bước báo cáo">
          {([1, 2, 3] as const).map((s) => (
            <li
              key={s}
              className={
                'rounded px-2 py-0.5 font-medium ' +
                (s === step
                  ? 'bg-[#0d3b6e] text-white'
                  : s < step
                    ? 'bg-emerald-100 text-emerald-900'
                    : 'bg-slate-100 text-slate-600')
              }
            >
              {s}
            </li>
          ))}
        </ol>
      </div>

      {step === 1 && (
        hasPreviousDeclaration ? (
          <div className="space-y-3">
            <p className="text-sm text-slate-700">
              Bản khai đã gửi cùng minh chứng trước. Bạn có thể bổ sung ảnh cho hồ sơ này.
            </p>
            <DeclarationSummary data={data} />
          </div>
        ) : (
          <DeclarationFields
            data={data}
            createdAt={violation.createdAt}
            violation={violation}
            disabled={busy}
            change={(value) => {
              onDataChange(value);
              onErrorChange('');
            }}
          />
        )
      )}

      {step === 2 && (
        <ReportPhotos
          photos={photos}
          maximum={maximum}
          disabled={busy}
          update={onPhotosChange}
          reportError={onErrorChange}
        />
      )}

      {step === 3 && (
        <div className="space-y-3">
          <DeclarationSummary data={data} />
          <p className="text-sm font-medium text-slate-800">
            Đã gửi {sentCount}/{photos.length} ảnh.
          </p>
          <ReportReview photos={photos} busy={busy} retry={key => onSend(key)} />
          {sentCount > 0 && sentCount < photos.length && (
            <p className="text-xs text-amber-800">
              Ảnh đã gửi thành công được lưu trong hồ sơ. Hãy hoàn tất hoặc thử lại các ảnh còn lại.
            </p>
          )}
        </div>
      )}

      {!hasPreviousDeclaration && (
        <p className={`text-xs sm:text-sm ${over ? 'font-medium text-red-800' : 'text-slate-600'}`} aria-live="polite">
          Tổng độ dài nội dung gửi kèm ảnh đầu tiên: {firstNote.length}/{noteLimit} ký tự.{' '}
          {over && lengthHint(data, firstCaption)}
        </p>
      )}

      {maximum === 0 && (
        <p role="alert" className="rounded bg-amber-50 p-3 text-sm text-amber-900">
          Hồ sơ đã đủ {maxPhotos} ảnh minh chứng.
        </p>
      )}

      {(error || uploadError) && (
        <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-800">
          {error || uploadError}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        {step > 1 && !attempted && (
          <button
            type="button"
            className={button}
            disabled={busy}
            onClick={() => {
              onStepChange((step - 1) as 1 | 2 | 3);
              onErrorChange('');
            }}
          >
            Quay lại
          </button>
        )}
        {step < 3 ? (
          <button type="button" className={primary} disabled={busy || over || !maximum} onClick={next}>
            Tiếp tục
          </button>
        ) : (
          canSendRemaining && (
            <button type="button" className={primary} disabled={busy} onClick={() => onSend()}>
              {busy ? 'Đang gửi…' : attempted ? 'Gửi ảnh còn lại' : 'Gửi minh chứng'}
            </button>
          )
        )}
        {onCancel && (
          <button type="button" className={button} disabled={busy} onClick={onCancel}>
            Đóng biểu mẫu
          </button>
        )}
      </div>
    </div>
  );
}
