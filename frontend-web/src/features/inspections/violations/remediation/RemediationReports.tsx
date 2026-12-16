import { dateText } from '../Controls';
import { roleLabels } from '../violations.types';
import type { Evidence } from '../violations.types';
import { parseRemediationNote } from './remediationNote';
import { localDay } from './remediationTypes';
import { DeclarationSummary } from './ReportReview';

export function RemediationReports({
  evidences,
  deadline,
}: {
  evidences: Evidence[];
  deadline: string;
}) {
  const deadlineDay = localDay(new Date(deadline));
  const parsedReports = evidences
    .flatMap((e) => {
      const parsed = parseRemediationNote(e.note);
      return parsed ? [{ evidence: e, data: parsed.data }] : [];
    })
    .sort((a, b) => Date.parse(b.evidence.uploadedAt) - Date.parse(a.evidence.uploadedAt));

  const rawNotes = evidences
    .filter(e => Boolean(e.note?.trim()) && !parseRemediationNote(e.note))
    .sort((a, b) => Date.parse(b.uploadedAt) - Date.parse(a.uploadedAt));

  if (!parsedReports.length && !rawNotes.length) return null;

  return (
    <section className="space-y-3" aria-label="Thông tin khắc phục do chủ cơ sở khai báo">
      {parsedReports.length > 0 && (
        <div className="space-y-2.5">
          <h3 className="font-bold text-slate-900">Thông tin khắc phục do chủ cơ sở khai báo</h3>
          {parsedReports.map(({ evidence, data }, index) => {
            const completedAfterDeadline = data.completedOn > deadlineDay;
            return (
              <details
                key={evidence.id}
                open={index === 0}
                className="rounded-lg border border-slate-200 bg-white p-3"
              >
                <summary className="flex cursor-pointer flex-wrap items-center gap-2 text-sm font-medium text-slate-800">
                  <span>
                    {evidence.uploadedBy.fullName || 'Chủ cơ sở'} · {dateText(evidence.uploadedAt)}
                  </span>
                  {completedAfterDeadline && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
                      Hoàn thành sau hạn
                    </span>
                  )}
                </summary>
                <div className="mt-3">
                  <DeclarationSummary data={data} />
                </div>
              </details>
            );
          })}
        </div>
      )}

      {rawNotes.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-sm font-semibold text-slate-800">Ghi chú kèm ảnh minh chứng</h4>
          <ul className="space-y-2 text-sm">
            {rawNotes.map((e) => (
              <li key={e.id} className="rounded-md border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs font-medium text-slate-600">
                  {e.fileName} · {e.uploadedBy.fullName || 'Chưa rõ'} ({roleLabels[e.uploadedByRole]}) ·{' '}
                  {dateText(e.uploadedAt)}
                </p>
                <p className="mt-1 whitespace-pre-line break-words text-slate-900">{e.note}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
