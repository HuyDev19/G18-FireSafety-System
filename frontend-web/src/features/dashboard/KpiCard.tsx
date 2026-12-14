import { ArrowUpRight, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';

interface Props {
  title: string; value: string; status: string; icon: LucideIcon;
  tone: 'red' | 'amber' | 'green' | 'gray' | 'navy';
  to?: string; ratio?: string; progress?: number | null;
}

export function KpiCard({ title, value, status, icon: Icon, tone, to, ratio, progress }: Props) {
  const label = [title, value, ratio, status].filter(Boolean).join(', ');
  const content = <>
    <div className="dash-kpi-heading"><Icon size={19} aria-hidden="true" /><h2>{title}</h2>
      {to && <ArrowUpRight className="dash-kpi-arrow" size={15} aria-hidden="true" />}</div>
    <div className="dash-reading"><strong className="dash-value">{value}</strong>{ratio && <span>{ratio} lịch</span>}</div>
    {progress !== undefined && <div className="dash-progress" aria-hidden="true">
      <i style={{ width: (progress ?? 0) + '%' }} /></div>}
    <span className="dash-muted">{status}</span>
  </>;
  const props = { className: 'dash-kpi', 'data-tone': tone, 'aria-label': label };
  return to ? <Link {...props} to={to}>{content}</Link> : <section {...props}>{content}</section>;
}
