import { EChart } from './EChart';
import type { DashboardSummary } from './dashboard.types';

const series = [
  { key: 'scheduled', name: 'Lịch kiểm tra', color: '#0d3b6e' },
  { key: 'completed', name: 'Đã hoàn thành', color: '#10b981' },
  { key: 'violations', name: 'Vi phạm phát sinh', color: '#f59e0b' },
] as const;

export function MonthlyTrendChart({ rows }: { rows: DashboardSummary['charts']['monthlyTrend'] }) {
  const months = rows.map(row => row.month.split('-').reverse().join('/'));
  return <section className="dash-panel">
    <h2>Kiểm tra và vi phạm trong 6 tháng</h2>
    {rows.some(row => row.scheduled || row.completed || row.violations) ? <>
      <EChart label="Xu hướng lịch kiểm tra, lịch hoàn thành và vi phạm theo tháng" option={{
        legend: { bottom: 0, textStyle: { fontSize: 10 }, itemWidth: 10, itemHeight: 10 },
        grid: { containLabel: true, top: 24, left: 2, right: 8, bottom: 48 },
        tooltip: { trigger: 'axis', renderMode: 'richText' },
        xAxis: { type: 'category', data: months }, yAxis: { type: 'value', minInterval: 1 },
        series: series.map(line => ({ name: line.name, type: 'bar', barMaxWidth: 20,
          label: { show: true, position: 'top', formatter: ({ value }: { value: number }) => value > 0 ? String(value) : '' },
          itemStyle: { color: line.color }, data: rows.map(row => row[line.key]) })),
      }} />
    </> : <p className="dash-empty">Chưa có hoạt động kiểm tra trong 6 tháng gần nhất</p>}
    <details className="dash-details"><summary>Xem bảng số liệu theo tháng</summary>
      <table><thead><tr><th scope="col">Tháng</th>{series.map(line =>
        <th scope="col" key={line.key}>{line.name}</th>)}</tr></thead>
        <tbody>{rows.map((row, i) => <tr key={row.month}><th scope="row">{months[i]}</th>
          {series.map(line => <td key={line.key}>{row[line.key]}</td>)}</tr>)}</tbody></table>
    </details>
  </section>;
}
