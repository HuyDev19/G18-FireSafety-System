import { useEffect, useState } from 'react';
import { CARD, BUTTON } from './constants';
import { errorMessage, getAuditLogs, isOfflineError, localDate, reportLabels, resultLabels, type AuditEntry } from './pc03.api';
import { useReadRetry } from './useOnlineStatus';

const actions: Record<AuditEntry['action'], string> = {
  CREATE: 'Lập biên bản', SAVE_DRAFT: 'Lưu bản nháp', SUBMIT: 'Nộp biên bản', APPROVE: 'Duyệt biên bản',
  REJECT: 'Trả lại biên bản', REVISE: 'Tạo phiên bản chỉnh sửa', PRINT: 'In biên bản',
};
const roles: Record<string, string> = { ADMIN: 'Quản trị viên', INSPECTOR: 'Cán bộ kiểm tra', LEADER: 'Lãnh đạo' };
const labels: Record<string, string> = {
  status: 'Trạng thái', attendees: 'Đoàn kiểm tra', representativeName: 'Đại diện cơ sở', representativeTitle: 'Chức vụ',
  parentAgencyName: 'Cơ quan cấp trên', inspectingAgencyName: 'Cơ quan kiểm tra', facilityStatement: 'Nội dung trình bày',
  previousRemedyResult: 'Khắc phục kỳ trước', conclusion: 'Kết luận', recommendation: 'Kiến nghị',
  remediationDeadline: 'Hạn khắc phục', startedAt: 'Bắt đầu', finishedAt: 'Kết thúc', submittedAt: 'Thời điểm nộp',
  approvedAt: 'Thời điểm duyệt', score: 'Điểm', result: 'Kết quả', reviewNote: 'Ý kiến duyệt',
  approvedById: 'Mã người duyệt', pdfHash: 'Mã xác thực SHA-256', previousVersionId: 'Phiên bản gốc', nextVersion: 'Phiên bản kế tiếp',
  itemCount: 'Số tiêu chí đã lưu', scoreBefore: 'Điểm trước', scoreAfter: 'Điểm sau', violationCount: 'Số vi phạm',
  riskScore: 'Điểm rủi ro', riskLevel: 'Mức rủi ro',
};
const values: Record<string, string> = { ...reportLabels, ...resultLabels, PASS: 'Đạt', FAIL: 'Không đạt', NA: 'Không áp dụng',
  HIGH: 'Cao', MEDIUM: 'Trung bình', LOW: 'Thấp' };
function display(value: unknown, field: string): string {
  if (value == null || value === '') return '—';
  if (Array.isArray(value)) return value.map(v => display(v, field)).join(', ') || '—';
  if (typeof value === 'object' && 'result' in value) {
    const item = value as { result: string; note?: string; imageUrls?: string[] };
    return [values[item.result] ?? item.result, item.note, ...(item.imageUrls ?? [])].filter(Boolean).join(' · ');
  }
  if (typeof value === 'object') return JSON.stringify(value);
  if (typeof value === 'string' && /^(startedAt|finishedAt|submittedAt|approvedAt|remediationDeadline)$/.test(field)
    && Number.isFinite(Date.parse(value))) return localDate(value, true);
  return (field === 'status' || field === 'result' || field === 'riskLevel') ? values[String(value)] ?? String(value) : String(value);
}

const OFFLINE_MESSAGE = 'Mất kết nối mạng. Nhật ký cần có mạng để tải.';

export function AuditTimeline({ id }: { id?: string }) {
  const [page, setPage] = useState(1);
  const { attempt, retry } = useReadRetry(Boolean(id));
  const [result, setResult] = useState<Awaited<ReturnType<typeof getAuditLogs>> | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!id) return;
    if (!attempt && !navigator.onLine) {
      setError(OFFLINE_MESSAGE);
      return;
    }
    const c = new AbortController();
    setResult(null); setError('');
    getAuditLogs(id, page, c.signal).then(r => { if (!c.signal.aborted) setResult(r); })
      .catch(e => {
        if (!c.signal.aborted) setError(isOfflineError(e) ? OFFLINE_MESSAGE : errorMessage(e));
      });
    return () => c.abort();
  }, [id, page, attempt]);
  return <section className={CARD + ' space-y-3'} aria-label="Lịch sử chỉnh sửa">
    <h2 className="font-semibold">Lịch sử chỉnh sửa</h2>
    {error ? <p role="alert">{error} <button className={BUTTON} onClick={retry}>Thử lại</button></p>
      : !id || result?.data.length === 0 ? <p>Chưa có nhật ký chỉnh sửa.</p>
      : !result ? <p role="status">Đang tải nhật ký…</p> : <ol className="space-y-3 border-l pl-4">
        {result.data.map(entry => <li key={entry.id} className="break-words">
          <strong>{actions[entry.action]}</strong> · <time dateTime={entry.createdAt}>{localDate(entry.createdAt, true)}</time>
          <p>{[entry.actorName, roles[entry.actorRole] ?? entry.actorRole].filter(Boolean).join(' · ')}</p>
          {entry.note && <p>Lý do: {entry.note}</p>}
          {entry.changes.length > 0 && <details><summary className="cursor-pointer">Chi tiết thay đổi ({entry.changes.length})</summary>
            <ul className="space-y-1 pl-3">{entry.changes.map((change, i) => <li key={i}>
              <strong>{labels[change.field] ?? change.field}</strong>: {display(change.before, change.field)} → {display(change.after, change.field)}
            </li>)}</ul></details>}
        </li>)}</ol>}
    {result && result.meta.totalPages > 1 && <nav aria-label="Trang nhật ký" className="flex items-center gap-3">
      <button className={BUTTON} disabled={page === 1} onClick={() => setPage(page - 1)}>Trước</button>
      <span>{page} / {result.meta.totalPages}</span>
      <button className={BUTTON} disabled={page >= result.meta.totalPages} onClick={() => setPage(page + 1)}>Sau</button>
    </nav>}
  </section>;
}
