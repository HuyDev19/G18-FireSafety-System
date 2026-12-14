import type { DashboardSummary } from './dashboard.types';
import { EChart } from './EChart';

const styles = {
  MINOR: { name: 'Nhẹ', color: '#647d91' }, MAJOR: { name: 'Nghiêm trọng', color: '#f59e0b' },
  CRITICAL: { name: 'Đặc biệt nghiêm trọng', color: '#ef4444' },
};

export function ViolationSeverityChart({ rows }: { rows: DashboardSummary['charts']['violationSeverity'] }) {
  const data = rows.map(({ severity, count }) => ({ name: styles[severity].name, value: count, itemStyle: { color: styles[severity].color } }));
  return <section className="dash-panel"><h2>Vi phạm đang mở theo mức độ</h2>
    {data.some(r => r.value > 0) ? <EChart label="Số vi phạm đang mở theo mức độ nghiêm trọng" option={{
      grid: { top: 10, left: 16, right: 32, bottom: 4, containLabel: true },
      xAxis: { type: 'value', minInterval: 1 }, yAxis: { type: 'category', inverse: true, data: data.map(r => r.name) },
      tooltip: { trigger: 'item', renderMode: 'richText', formatter: '{b}: {c} vi phạm' },
      series: [{ type: 'bar', barMaxWidth: 20, label: { show: true, position: 'right' }, data }],
    }} /> : <p className="dash-empty">Không có vi phạm đang mở.</p>}
    <ul className="dash-legend">{data.map(r => <li key={r.name}><i aria-hidden="true" style={{ background: r.itemStyle.color }} />
      {r.name} ({r.value})</li>)}</ul>
  </section>;
}
