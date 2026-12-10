import { useState } from 'react';
import type { Decision, Inspection } from './pc03.api';
import { criterionCode } from './checklist';
import { BUTTON, DETAIL_CARD, FIELD_INPUT, FIELD_LABEL } from './constants';

export function InspectionReview({ report, busy, review }: {
  report: Inspection; busy: boolean; review: (decision: Decision, note: string) => void;
}) {
  const [note, setNote] = useState('');
  const failures = report.items.filter(item => item.result === 'FAIL');
  const resultLabels = { PASSED: 'Đạt', CONDITIONAL: 'Đạt có điều kiện', FAILED: 'Không đạt' };
  return <section className={DETAIL_CARD}>
    <h2 className="font-semibold">Lãnh đạo duyệt biên bản PC03</h2>
    <p>{resultLabels[report.result]} · {report.score}/100 điểm kiểm tra</p>
    {failures.length > 0 && <ul className="list-disc pl-5">{failures.map(({ criteria, note }) =>
      <li key={criteria.id}>{[criterionCode(criteria), criteria.content, note].filter(Boolean).join(' · ')}</li>)}</ul>}
    <label className={FIELD_LABEL}>Ý kiến duyệt (bắt buộc khi trả lại)
      <textarea className={FIELD_INPUT} rows={3} value={note} disabled={busy} onChange={e => setNote(e.target.value)} />
    </label>
    <div className="flex gap-2">
      <button className={BUTTON + ' bg-blue-700 text-white'} disabled={busy} onClick={() => review('APPROVED', note)}>Duyệt biên bản</button>
      <button className={BUTTON + ' disabled:opacity-50'} disabled={busy || !note.trim()} onClick={() => review('REJECTED', note)}>Trả lại</button>
    </div>
  </section>;
}
