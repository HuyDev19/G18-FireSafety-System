import type { RiskChange } from './violations.types';
import { riskLabels } from './violations.types';

export function RiskChangeNotice({ risk, message, verification }: { risk?: RiskChange | null; message: string; verification?: boolean }) {
  let change = '';
  if (risk) {
    const { scoreBefore, scoreAfter, riskLevel, overriddenPreserved } = risk;
    const before = `${scoreBefore} (${riskLabels[scoreBefore >= 65 ? 'HIGH' : scoreBefore >= 35 ? 'MEDIUM' : 'LOW']})`;
    const after = `${scoreAfter} (${riskLabels[riskLevel]})`;
    if (overriddenPreserved) change = `Điểm rủi ro cơ sở được giữ ở mức ${after} do đang áp dụng điều chỉnh thủ công.`;
    else if (scoreBefore === scoreAfter) change = `Điểm rủi ro cơ sở giữ nguyên ở mức ${after}.`;
    else if (scoreBefore > scoreAfter) change = `Điểm rủi ro cơ sở giảm từ ${before} xuống ${after}.`;
    else change = `Điểm rủi ro cơ sở tăng từ ${before} lên ${after}.` +
      (verification ? ' Hệ thống đã tính lại toàn cơ sở, bao gồm các nhóm tiêu chí khác.' : '');
  }
  const style = risk === null
    ? 'border-blue-200 bg-blue-50 text-blue-900'
    : 'border-emerald-200 bg-emerald-50 text-emerald-900';
  return <p role="status" className={`rounded-lg border p-4 text-sm font-medium ${style}`}>{message}{change && ' ' + change}</p>;
}
