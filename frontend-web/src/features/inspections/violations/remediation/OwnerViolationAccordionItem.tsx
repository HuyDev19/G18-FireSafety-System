import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Eye } from 'lucide-react';
import { button, dateText } from '../Controls';
import { getOverdueDays, severityLabels, statusLabels } from '../violations.types';
import type { Violation } from '../violations.types';
import { effectiveGroup, groupLabels } from './remediation.groups';
import { toRemediationData } from './remediationData';
import { buildRemediationNote, noteLimit, wireNote } from './remediationNote';
import type { Declaration, ReportPhoto } from './remediationTypes';
import { emptyDeclaration, maxPhotos } from './remediationTypes';
import { validateRemediation } from './remediationValidation';
import { RemediationWizardBody } from './RemediationWizardBody';

export interface ViolationDraft {
  step: 1 | 2 | 3;
  data: Declaration;
  photos: ReportPhoto[];
  error: string;
  attempted: boolean;
  completed: boolean;
}

export function createEmptyDraft(): ViolationDraft {
  return {
    step: 1,
    data: { ...emptyDeclaration },
    photos: [],
    error: '',
    attempted: false,
    completed: false,
  };
}

export function hasDraftInput(draft?: ViolationDraft): boolean {
  if (!draft || draft.completed) return false;
  const { data, photos } = draft;
  const hasUnsentPhoto = photos.some(p => p.state !== 'sent');
  if (photos.length > 0 && hasUnsentPhoto) return true;
  return Boolean(
    data.measure.trim()
    || data.completedOn
    || data.performer.trim()
    || data.documentNumber.trim()
    || data.remarks.trim()
    || data.confirmed
    || data.group
    || Object.values(data.details).some(value => value.trim()),
  );
}

/** Ảnh đầu đã gửi (vi phạm chuyển Chờ nghiệm thu) nhưng vẫn còn ảnh chưa gửi được. */
export function hasUnsentPhotos(draft?: ViolationDraft): boolean {
  return Boolean(draft && !draft.completed
    && draft.photos.some(p => p.state === 'sent') && draft.photos.some(p => p.state !== 'sent'));
}

export function isDraftReady(draft: ViolationDraft | undefined, violation: Violation): boolean {
  if (!draft || draft.completed) return false;
  if (violation.status !== 'OPEN' && violation.status !== 'OVERDUE') return false;
  if (Object.keys(validateRemediation(draft.data, violation)).length) return false;
  if (!draft.photos.length) return false;
  const note = buildRemediationNote(toRemediationData(draft.data, violation), draft.photos[0].caption);
  if (wireNote(note).length > noteLimit) return false;
  // Ảnh lỗi phải được chủ cơ sở thử lại hoặc thay riêng, nút gửi tất cả bỏ qua.
  return draft.photos[0].state !== 'failed' && draft.photos.some(p => p.state === 'ready');
}

function deadlineLabel(item: Violation): string {
  if (item.status !== 'OPEN' && item.status !== 'OVERDUE') return '';
  const days = getOverdueDays(item.deadline);
  if (days) return `Quá hạn ${days} ngày`;
  const left = Math.max(0, Math.ceil((Date.parse(item.deadline) - Date.now()) / 86_400_000));
  return `Còn ${left} ngày`;
}

export function OwnerViolationAccordionItem({
  violation,
  draft,
  expanded,
  sendingThis,
  globalBusy,
  existingCount,
  justSubmitted,
  onToggle,
  onOpenDetail,
  onDraftChange,
  onSendSingle,
}: {
  violation: Violation;
  draft: ViolationDraft;
  expanded: boolean;
  sendingThis: boolean;
  globalBusy: boolean;
  existingCount: number;
  justSubmitted: boolean;
  onToggle: () => void;
  onOpenDetail: () => void;
  onDraftChange: (updater: (prev: ViolationDraft) => ViolationDraft) => void;
  onSendSingle: (onlyKey?: string) => void;
}) {
  const reportable = violation.status === 'OPEN' || violation.status === 'OVERDUE'
    || (violation.status === 'FIXING' && hasUnsentPhotos(draft));
  const overdue = violation.status === 'OVERDUE';
  const overdueDays = overdue ? getOverdueDays(violation.deadline) : 0;
  const ready = isDraftReady(draft, violation);
  const hasFailed = draft.photos.some(p => p.state === 'failed');
  const sentCount = draft.photos.filter(p => p.state === 'sent').length;
  const remainingQuota = Math.max(0, maxPhotos - existingCount);
  const deadlineNote = deadlineLabel(violation);
  const group = effectiveGroup(draft.data.group, violation);

  const statusTone =
    violation.status === 'OVERDUE'
      ? 'bg-red-100 text-red-900'
      : violation.status === 'OPEN'
        ? 'bg-blue-100 text-blue-900'
        : violation.status === 'FIXING'
          ? 'bg-amber-100 text-amber-900'
          : 'bg-emerald-100 text-emerald-900';

  return (
    <article
      className={
        'w-full min-w-0 rounded-lg border bg-white ' +
        (overdue ? 'border-red-300 border-l-4 border-l-red-600' : 'border-slate-200')
      }
    >
      <div className="flex flex-col gap-3 p-4 sm:p-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold ${statusTone}`}>
              {overdue && <AlertTriangle aria-hidden="true" size={12} />}
              {statusLabels[violation.status]}
            </span>
            {overdue && (
              <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 font-semibold text-red-800">
                Nộp muộn · Quá hạn {overdueDays} ngày
              </span>
            )}
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-700">
              Mức độ: {severityLabels[violation.severity]}
            </span>
            {group !== 'GENERAL' && (
              <span className="rounded-full bg-sky-50 px-2.5 py-0.5 font-medium text-sky-900">
                Loại: {groupLabels[group]}
              </span>
            )}
            {reportable && ready && !hasFailed && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-800">
                <CheckCircle2 aria-hidden="true" size={12} />
                Đã sẵn sàng gửi ({draft.photos.length} ảnh)
              </span>
            )}
            {reportable && hasFailed && (
              <span className="rounded-full bg-red-50 px-2.5 py-0.5 font-semibold text-red-800">
                Có ảnh gửi lỗi ({sentCount}/{draft.photos.length} đã gửi)
              </span>
            )}
          </div>

          <h3 className="break-words text-base font-semibold text-slate-900">{violation.description}</h3>

          <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-sm text-slate-700 md:grid-cols-2">
            <div>
              <dt className="inline font-medium text-slate-900">Cơ sở: </dt>
              <dd className="inline break-words">{violation.facility.code} · {violation.facility.name}</dd>
            </div>
            <div>
              <dt className="inline font-medium text-slate-900">Hạn khắc phục: </dt>
              <dd className={`inline ${overdue ? 'font-medium text-red-800' : ''}`}>
                {dateText(violation.deadline)}
                {deadlineNote ? ` · ${deadlineNote}` : ''}
              </dd>
            </div>
            <div>
              <dt className="inline font-medium text-slate-900">Căn cứ pháp lý: </dt>
              <dd className="inline break-words">{violation.legalBasis || 'Chưa ghi nhận'}</dd>
            </div>
            <div>
              <dt className="inline font-medium text-slate-900">Biện pháp yêu cầu: </dt>
              <dd className="inline break-words">{violation.actionTaken || 'Chưa ghi nhận'}</dd>
            </div>
          </dl>

          {justSubmitted && (
            <p role="status" className="rounded bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-900">
              Đã gửi minh chứng, đang chờ cán bộ nghiệm thu.
            </p>
          )}

          {reportable && violation.resolutionNote && (
            <p className="rounded bg-amber-50 px-3 py-2 text-sm text-amber-950">
              <strong>Lý do từ chối gần nhất: </strong>
              {violation.resolutionNote}
            </p>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button type="button" className={button} onClick={onOpenDetail}>
            <Eye aria-hidden="true" size={16} />
            Xem chi tiết
          </button>
          {reportable && (
            <button
              type="button"
              aria-expanded={expanded}
              className={
                'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md px-3.5 py-2 text-sm font-semibold ' +
                (expanded
                  ? 'border border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200'
                  : 'bg-[#0d3b6e] text-white hover:bg-blue-900')
              }
              onClick={onToggle}
            >
              {expanded ? (
                <>
                  Thu gọn
                  <ChevronUp aria-hidden="true" size={16} />
                </>
              ) : (
                <>
                  {violation.resolutionNote ? 'Báo cáo lại' : 'Báo cáo khắc phục'}
                  {overdue ? ' · Nộp muộn' : ''}
                  <ChevronDown aria-hidden="true" size={16} />
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {reportable && expanded && (
        <div className="w-full border-t border-slate-200 bg-slate-50/40 p-4 sm:p-5">
          <RemediationWizardBody
            violation={violation}
            step={draft.step}
            data={draft.data}
            photos={draft.photos}
            error={draft.error}
            attempted={draft.attempted}
            busy={sendingThis || globalBusy}
            maximum={remainingQuota}
            onStepChange={(nextStep) => onDraftChange(prev => ({ ...prev, step: nextStep }))}
            onDataChange={(nextData) => onDraftChange(prev => ({ ...prev, data: nextData }))}
            onPhotosChange={(nextPhotos) => onDraftChange(prev => ({ ...prev, photos: nextPhotos }))}
            onErrorChange={(msg) => onDraftChange(prev => ({ ...prev, error: msg }))}
            onSend={onSendSingle}
          />
        </div>
      )}
    </article>
  );
}
