import { useState } from 'react';
import type { ViolationEvidence } from './facilityViolations.types';
import { formatViolationDate, violationRoleLabels } from './facilityViolations.presentation';

function Evidence({ evidence, onRefresh }: { evidence: ViolationEvidence; onRefresh: () => void }) {
  const [failed, setFailed] = useState(false);
  return <li className="violation-evidence">
    <div className="violation-evidence-image">{failed ? <div role="status">
      <p>Ảnh không tải được hoặc liên kết đã hết hạn.</p>
      <button type="button" className="violation-link" onClick={onRefresh}>Tải lại minh chứng</button>
    </div> : <img src={evidence.presignedUrl} crossOrigin="anonymous" referrerPolicy="no-referrer"
      alt={'Minh chứng: ' + evidence.fileName} onError={() => setFailed(true)} />}</div>
    <div className="violation-evidence-info"><h4>{evidence.fileName}</h4>
      <p>{evidence.uploadedBy.fullName.trim() || 'Chưa cập nhật người nộp'} · {violationRoleLabels[evidence.uploadedByRole]}</p>
      <p><time dateTime={evidence.uploadedAt}>{formatViolationDate(evidence.uploadedAt, true)}</time></p>
      {evidence.note && <p className="violation-prose">{evidence.note}</p>}
    </div>
  </li>;
}
export function FacilityViolationEvidenceList({ evidences, onRefresh }: {
  evidences: ViolationEvidence[]; onRefresh: () => void;
}) {
  return <section className="violation-evidences" aria-label="Minh chứng đã nộp">
    <h3>Minh chứng đã nộp</h3>
    {evidences.length ? <ul>{evidences.map((entry) => <Evidence key={entry.id + entry.presignedUrl}
      evidence={entry} onRefresh={onRefresh} />)}</ul> : <p>Chưa có minh chứng để hiển thị.</p>}
  </section>;
}
