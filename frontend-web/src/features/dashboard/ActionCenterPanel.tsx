import { Link } from 'react-router-dom';
import { ArrowUpRight, CalendarClock, CalendarDays, ClipboardCheck, FileCheck2, Building2 } from 'lucide-react';
import type { DashboardSummary } from './dashboard.types';

const items = [
  { key: 'pendingInspectionApprovals', label: 'Biên bản chờ duyệt', to: '/inspections', tone: 'amber', Icon: FileCheck2 },
  { key: 'pendingViolationAcceptance', label: 'Vi phạm chờ nghiệm thu', to: '/violations-incidents', tone: 'amber', Icon: ClipboardCheck },
  { key: 'overdueSchedules', label: 'Lịch quá hạn', to: '/schedules', tone: 'red', Icon: CalendarClock },
  { key: 'upcomingSchedules7d', label: 'Lịch trong 7 ngày tới', to: '/schedules', tone: 'navy', Icon: CalendarDays },
  { key: 'facilitiesOverdueInspection', label: 'Cơ sở quá hạn kiểm tra', to: '/facilities', tone: 'red', Icon: Building2 },
] as const;

export function ActionCenterPanel({ actions }: { actions: DashboardSummary['actions'] }) {
  return <section className="dash-panel dash-actions"><h2>Việc cần xử lý</h2>
    {items.every(({ key }) => actions[key].count === 0) && <p className="dash-cleared">Không có việc tồn đọng</p>}
    <ul>{items.map(({ key, label, to, tone, Icon }) => {
      const { count } = actions[key];
      return <li key={key}><Link to={to} data-tone={count ? tone : 'gray'} className={count ? '' : 'dash-action-zero'}>
        <span className="dash-action-icon"><Icon size={18} aria-hidden="true" /></span>
        <span className="dash-action-count">{count.toLocaleString('vi-VN')}</span>
        <span className="dash-action-label">{label}</span>
        {count === 0 && <small>Không có</small>}<ArrowUpRight className="dash-action-arrow" size={14} aria-hidden="true" />
      </Link></li>;
    })}</ul>
  </section>;
}
