import { AlertTriangle, Clock } from 'lucide-react';
import { dateText } from './Controls';
import { submitter } from './EvidenceGallery';
import { getOverdueDays } from './violations.types';
import type { ViolationDetail } from './violations.types';

interface TimelineEvent {
  id: string;
  at: string;
  label: string;
  note: string | null;
  badge?: { text: string; tone: 'danger' | 'warn' };
}

export function ViolationTimeline({ item }: { item: ViolationDetail }) {
  const deadlineMs = Date.parse(item.deadline);
  const overdueDays = getOverdueDays(item.deadline);
  const deadlinePassed = item.status === 'OVERDUE' || (item.status !== 'RESOLVED' && overdueDays > 0);
  const resolvedLate = item.status === 'RESOLVED' && item.resolvedAt && Date.parse(item.resolvedAt) > deadlineMs;

  const events: TimelineEvent[] = [
    {
      id: 'created',
      at: item.createdAt,
      label: 'Lập vi phạm',
      note: item.inspectionId ? `Mã biên bản kiểm tra: ${item.inspectionId}` : null,
    },
    {
      id: 'deadline',
      at: item.deadline,
      label: 'Hạn khắc phục',
      note: deadlinePassed ? `Đã quá hạn ${overdueDays} ngày` : resolvedLate ? 'Đã qua hạn trước khi nghiệm thu' : null,
      badge: deadlinePassed
        ? { text: 'Quá hạn', tone: 'danger' as const }
        : resolvedLate
          ? { text: 'Qua hạn', tone: 'warn' as const }
          : undefined,
    },
    ...item.evidences.map((e): TimelineEvent => {
      const late = Date.parse(e.uploadedAt) > deadlineMs;
      const details = [submitter(e), e.fileName].join(' · ');
      return {
        id: e.id,
        at: e.uploadedAt,
        label: 'Nộp ảnh minh chứng',
        note: details,
        badge: late ? { text: 'Nộp sau hạn', tone: 'warn' } : undefined,
      };
    }),
    ...(item.resolvedAt
      ? [{
          id: 'resolved',
          at: item.resolvedAt,
          label: 'Nghiệm thu đạt',
          note: item.resolutionNote ? `Ghi chú nghiệm thu: ${item.resolutionNote}` : 'Không có ghi chú thêm.',
        }]
      : []),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));

  return (
    <section aria-label="Quá trình xử lý" className="space-y-3">
      <h3 className="flex items-center gap-2 font-bold text-slate-900">
        <Clock aria-hidden="true" size={16} className="text-[#0d3b6e]" />
        Quá trình xử lý
      </h3>
      <ol className="ml-1 space-y-3 border-l-2 border-slate-200 pl-4 text-sm">
        {events.map((e) => (
          <li key={e.id} className="space-y-0.5">
            <p className="flex flex-wrap items-center gap-2">
              <strong>{e.label}</strong>
              <span className="text-slate-500">·</span>
              <time dateTime={e.at} className="text-slate-700">{dateText(e.at)}</time>
              {e.badge && (
                <span className={
                  'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ' +
                  (e.badge.tone === 'danger' ? 'bg-red-100 text-red-900' : 'bg-amber-100 text-amber-900')
                }>
                  <AlertTriangle aria-hidden="true" size={12} />
                  {e.badge.text}
                </span>
              )}
            </p>
            {e.note && <p className="break-words text-slate-600">{e.note}</p>}
          </li>
        ))}
      </ol>
      {!item.resolvedAt && item.resolutionNote && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          <p className="font-semibold">Lý do từ chối gần nhất</p>
          <p className="mt-1 break-words">{item.resolutionNote}</p>
        </div>
      )}
    </section>
  );
}
