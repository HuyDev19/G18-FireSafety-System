import { useCallback } from 'react';
import { getFacilityById } from '../../facilities/facilities.api';
import { LoadStatus } from './Controls';
import { useRemote } from './useRemote';
import { record } from './violations.api';
import { riskLabels } from './violations.types';

const groups = [
  ['typeScore', 'Loại hình cơ sở'],
  ['scaleScore', 'Quy mô'],
  ['equipmentScore', 'Thiết bị'],
  ['historyScore', 'Vi phạm và sự cố'],
] as const;

export function FacilityRiskSummary({ facilityId }: { facilityId: string }) {
  const load = useCallback(async (signal: AbortSignal) => (await getFacilityById(facilityId, signal)).data, [facilityId]);
  const { value, loading, error, refresh } = useRemote(load, true);
  if (!value && loading) return <p role="status" className="text-sm text-slate-600">Đang lấy điểm rủi ro của cơ sở…</p>;
  if (!value) return <LoadStatus loading={false} error={error} retry={refresh} />;
  const latest = value.riskAssessments?.[0];
  const breakdown = latest?.breakdown;
  const scores = groups.map(([key]) => record(breakdown) ? breakdown[key] : undefined);
  const showGroups = !value.riskOverridden && !latest?.isManual && latest?.score === value.riskScore
    && scores.every((n): n is number => typeof n === 'number' && Number.isFinite(n))
    && scores.reduce((sum, n) => sum + n, 0) === value.riskScore;
  return <section aria-label="Điểm rủi ro cơ sở" className="space-y-1 text-sm">
    <p>Điểm rủi ro cơ sở hiện tại · <strong>{value.riskScore}/100 ({riskLabels[value.riskLevel]})</strong></p>
    {value.riskOverridden && <p>Đang áp dụng điểm điều chỉnh thủ công.</p>}
    {showGroups && <details>
      <summary className="cursor-pointer text-blue-800">Xem điểm từng nhóm</summary>
      <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 rounded-md bg-slate-50 p-3">
        {groups.map(([key, label], i) => <div key={key} className="contents">
          <dt>{label}</dt><dd>{scores[i]} điểm</dd>
        </div>)}
      </dl>
    </details>}
  </section>;
}
