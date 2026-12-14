import { Link, useNavigate } from 'react-router-dom';
import { EChart } from './EChart';
import type { DashboardSummary } from './dashboard.types';

function districtLink(district: string) {
  return '/facilities?' + new URLSearchParams({ riskLevel: 'HIGH', district }).toString();
}

export function DistrictBarChart({ rows }: { rows: DashboardSummary['charts']['topHighRiskDistricts'] }) {
  const navigate = useNavigate();
  return <section className={'dash-panel' + (rows.length <= 2 ? ' dash-district-short' : '')}>
    <h2>Quận, huyện có nhiều cơ sở nguy cơ cao</h2>
    {rows.length ? <>
      <p className="dash-chart-hint">Bấm cột để xem danh sách cơ sở</p>
      <EChart label="Năm địa bàn có nhiều cơ sở nguy cơ cao nhất" onSelect={name => navigate(districtLink(name))}
        option={{
          grid: { left: 8, right: 40, top: 12, bottom: 8, containLabel: true },
          tooltip: { trigger: 'item', renderMode: 'richText', formatter: '{b}: {c} cơ sở' },
          xAxis: { type: 'value', minInterval: 1, splitLine: { lineStyle: { color: '#e6ecf4' } } },
          yAxis: { type: 'category', inverse: true, data: rows.map(row => row.district),
            axisTick: { show: false }, axisLine: { show: false } },
          series: [{ type: 'bar', barMaxWidth: 22, itemStyle: { color: '#0d3b6e', borderRadius: [0, 3, 3, 0] },
            label: { show: true, position: 'right' }, data: rows.map(row => row.highRiskCount) }],
        }} />
      <ul className="dash-districts">{rows.map(row => <li key={row.district}>
        <Link to={districtLink(row.district)}>{row.district} ({row.highRiskCount})</Link>
      </li>)}</ul>
    </> : <p className="dash-empty">Chưa có cơ sở nguy cơ cao trong phạm vi này.</p>}
  </section>;
}
