import { EChart } from './EChart';
import type { DashboardSummary, RiskLevel } from './dashboard.types';

const levels: Record<RiskLevel, { name: string; color: string }> = {
  LOW: { name: 'Thấp', color: '#10b981' }, MEDIUM: { name: 'Trung bình', color: '#f59e0b' },
  HIGH: { name: 'Cao', color: '#ef4444' },
};

export function RiskDonutChart({ rows }: { rows: DashboardSummary['charts']['riskDistribution'] }) {
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  const data = rows.map(({ level, count }) => ({
    name: levels[level].name, value: count, itemStyle: { color: levels[level].color },
  }));
  return <section className="dash-panel">
    <h2>Phân bố mức rủi ro</h2>
    {total ? <div className="dash-risk-body"><div className="dash-donut">
      <EChart label="Phân bố cơ sở theo ba mức rủi ro" option={{
        tooltip: { trigger: 'item', renderMode: 'richText', formatter: '{b}: {c} cơ sở ({d}%)' },
        series: [{ type: 'pie', radius: ['66%', '87%'], label: { show: false }, data,
          itemStyle: { borderColor: '#fff', borderWidth: 2 } }],
      }} />
      <div className="dash-donut-total" aria-hidden="true"><strong>{total.toLocaleString('vi-VN')}</strong>cơ sở</div>
    </div>
    <ul className="dash-risk-list">{data.map(row => <li key={row.name}>
      <span><i style={{ background: row.itemStyle.color }} aria-hidden="true" />{row.name}</span>
      <strong>{row.value.toLocaleString('vi-VN')} <small>({(row.value / total * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%)</small></strong>
    </li>)}</ul></div> : <p className="dash-empty">Chưa có cơ sở đang quản lý.</p>}
  </section>;
}
