import { Link } from 'react-router-dom';
import type { DashboardSummary } from './dashboard.types';

import { expiryStatus } from './dashboard-time';

export function QuickAlertsPanel({ alerts, generatedAt }: { alerts: DashboardSummary['alerts']; generatedAt: string }) {
  return <div className="dash-grid">
    <section className="dash-panel"><h2>Cơ sở nguy cơ cao cần chú ý</h2>
      {alerts.highRiskFacilities.length ? <ul className="dash-alerts">{alerts.highRiskFacilities.map(site =>
        <li key={site.id}><div><Link to={'/facilities/' + encodeURIComponent(site.id)} state={{ from: '/facilities?riskLevel=HIGH' }}>{site.name}</Link>
          <small>{site.code} · {site.district}</small></div><strong>{site.riskScore} điểm</strong></li>)}</ul>
        : <p className="dash-empty">Chưa có cơ sở nguy cơ cao.</p>}
    </section>
    <section className="dash-panel"><h2>Thiết bị hết hạn trong 30 ngày tới</h2>
      {alerts.expiringEquipments.length ? <ul className="dash-alerts">{alerts.expiringEquipments.map(item => {
        const expiry = expiryStatus(item.earliestExpiresAt, generatedAt);
        return <li key={item.facilityId}><div><Link to={'/facilities/' + encodeURIComponent(item.facilityId)}>{item.facilityName}</Link>
          <small>{item.district} · {item.equipmentCount} thiết bị</small>
          <small>{item.sampleNames.join(', ')}</small></div>
          <div className="dash-expiry" data-tone={expiry.tone}><strong>{expiry.label}</strong>
            <time dateTime={item.earliestExpiresAt}>{expiry.date}</time></div></li>;
      })}</ul>
        : <p className="dash-empty">Không có thiết bị sắp hết hạn trong 30 ngày tới.</p>}
    </section>
  </div>;
}
