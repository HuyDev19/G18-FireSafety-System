import { Building2, CalendarCheck, ClipboardList, ShieldAlert } from 'lucide-react';
import type { DashboardSummary } from './dashboard.types';
import { KpiCard } from './KpiCard';

export function DashboardIndicators({ kpis }: { kpis: DashboardSummary['kpis'] }) {
  const { rate, completed, total, period } = kpis.inspectionCompletion;
  const completionTone = rate === null ? 'gray' : rate >= 80 ? 'green' : rate >= 50 ? 'amber' : 'red';
  const hasHigh = kpis.highRiskFacilities > 0;
  const hasOverdue = kpis.overdueViolations > 0;
  const hasOpen = kpis.openViolations > 0;
  return <div className="dash-kpis">
    <KpiCard title="Cơ sở đang quản lý" value={kpis.totalFacilities.toLocaleString('vi-VN')}
      status="Đang hoạt động" tone="navy" icon={Building2} to="/facilities" />
    <KpiCard title="Cơ sở nguy cơ cao" value={kpis.highRiskFacilities.toLocaleString('vi-VN')}
      status={hasHigh ? 'Cần chú ý' : 'Ổn định'} tone={hasHigh ? 'red' : 'green'} icon={ShieldAlert}
      to="/facilities?riskLevel=HIGH" />
    <KpiCard title="Vi phạm đang mở" value={kpis.openViolations.toLocaleString('vi-VN')} icon={ClipboardList}
      status={kpis.overdueViolations + ' quá hạn · ' + (hasOverdue ? 'Cần xử lý' : hasOpen ? 'Đang theo dõi' : 'Ổn định')}
      tone={hasOverdue ? 'red' : hasOpen ? 'amber' : 'green'} to="/violations-incidents" />
    <KpiCard title="Hoàn thành lịch kiểm tra"
      value={rate === null ? '—' : rate.toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + '%'}
      ratio={completed + '/' + total} status={rate === null ? 'Chưa có lịch hợp lệ' :
        (rate >= 80 ? 'Đạt tiến độ' : rate >= 50 ? 'Đang theo dõi' : 'Cần chú ý') + ' · ' + (period === 'month' ? 'Tháng này' : 'Quý này')}
      tone={completionTone} icon={CalendarCheck} progress={rate} />
  </div>;
}
