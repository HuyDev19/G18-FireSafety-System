import { useState } from 'react';
import { Map, MapPin, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuthStore } from '../../stores/useAuthStore';
import type { DashboardPeriod, DashboardSummary } from './dashboard.types';
import { useDashboardSummary } from './useDashboardSummary';
import { DistrictBarChart } from './DistrictBarChart';
import { DashboardIndicators } from './DashboardIndicators';
import { ActionCenterPanel } from './ActionCenterPanel';
import { ViolationSeverityChart } from './ViolationSeverityChart';
import { formatUpdate } from './dashboard-time';
import { MonthlyTrendChart } from './MonthlyTrendChart';
import { QuickAlertsPanel } from './QuickAlertsPanel';
import { RiskDonutChart } from './RiskDonutChart';
import './dashboard.css';

function scopeLabel({ role, districts }: DashboardSummary['scope']) {
  if (districts === 'ALL') return 'Toàn TP.HCM';
  const areas = districts.join(', ');
  if (role !== 'INSPECTOR') return areas;
  return areas ? areas + ' và các cơ sở được giao trực tiếp' : 'Các cơ sở được giao trực tiếp';
}

function Dashboard() {
  const [period, setPeriod] = useState<DashboardPeriod>('month');
  const { result, retry } = useDashboardSummary(period);
  return <div className="dash-page">
    <header className="dash-header">
      <div><h1>Tổng quan PCCC</h1>
        {result.status === 'ready' && <p className="dash-scope"><MapPin size={15} aria-hidden="true" />
          Phạm vi: {scopeLabel(result.data.scope)}</p>}</div>
      <div className="dash-tools">
        {result.status === 'ready' && <time dateTime={result.data.generatedAt}>Cập nhật lúc {formatUpdate(result.data.generatedAt)}</time>}
        <button type="button" disabled={result.status === 'loading'} onClick={retry}><RefreshCw aria-hidden="true" size={16} />Làm mới</button>
        <Link className="dash-map" to="/map"><Map size={17} aria-hidden="true" />Xem bản đồ PCCC</Link></div>
    </header>
    <div className="dash-toolbar"><label htmlFor="dashboard-period">Kỳ của thẻ “Hoàn thành lịch kiểm tra”</label>
      <select id="dashboard-period" value={period} onChange={e => setPeriod(e.target.value === 'quarter' ? 'quarter' : 'month')}>
        <option value="month">Tháng này</option><option value="quarter">Quý này</option>
      </select></div>
    {result.status === 'loading' && <p className="dash-feedback" role="status">Đang tải số liệu tổng quan…</p>}
    {result.status === 'error' && <div className="dash-feedback" role="alert">
      <p>Chưa tải được số liệu tổng quan.</p><button type="button" onClick={retry}>Thử lại</button>
    </div>}
    {result.status === 'ready' && <>
      <DashboardIndicators kpis={result.data.kpis} />
      <ActionCenterPanel actions={result.data.actions} generatedAt={result.data.generatedAt} />
      <div className="dash-grid"><RiskDonutChart rows={result.data.charts.riskDistribution} />
        <DistrictBarChart rows={result.data.charts.topHighRiskDistricts} /></div>
      <div className="dash-grid"><ViolationSeverityChart rows={result.data.charts.violationSeverity} />
        <MonthlyTrendChart rows={result.data.charts.monthlyTrend} /></div>
      <QuickAlertsPanel alerts={result.data.alerts} generatedAt={result.data.generatedAt} />
    </>}
  </div>;
}

export function DashboardReportPage() {
  const user = useAuthStore(state => state.user);
  return <Dashboard key={JSON.stringify([user?.id, user?.role, user?.areaCode])} />;
}
