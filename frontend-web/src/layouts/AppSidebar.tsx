import { LogOut, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import pcccLogo from '../assets/pccc-logo.png';
import { getLayoutNavigation } from './layout.navigation';

export interface AppSidebarProps {
  id: string;
  role: unknown;
  variant?: 'desktop' | 'mobile';
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  onClose?: () => void;
  onNavigate?: () => void;
  onLogout: () => void;
}

export function AppSidebar({
  id, role, variant = 'desktop', collapsed = false,
  onToggleCollapsed, onClose, onNavigate, onLogout,
}: AppSidebarProps) {
  const compact = variant === 'desktop' && collapsed;
  const items = getLayoutNavigation(role);
  const logo = <img src={pcccLogo} alt="" width={44} height={44} />;

  return (
    <aside id={id} className={`app-sidebar app-sidebar--${variant}${compact ? ' app-sidebar--collapsed' : ''}`}
      aria-label="Thanh điều hướng">
      <div className="app-sidebar-brand">
        {compact ? (
          <button type="button" className="app-sidebar-expand" onClick={onToggleCollapsed}
            aria-label="Mở rộng thanh bên" aria-expanded={false} aria-controls={id}>
            {logo}
            <PanelLeftOpen size={20} aria-hidden="true" />
            <span className="app-sidebar-tooltip" aria-hidden="true">Mở rộng thanh bên</span>
          </button>
        ) : (
          <>
            <span className="app-sidebar-logo">{logo}</span>
            <span className="app-sidebar-brand-name">QUẢN LÝ CƠ SỞ PCCC</span>
            <button type="button" className="app-sidebar-control"
              onClick={variant === 'mobile' ? onClose : onToggleCollapsed}
              aria-label={variant === 'mobile' ? 'Đóng menu điều hướng' : 'Thu gọn thanh bên'}
              aria-expanded={variant === 'desktop' ? true : undefined}
              aria-controls={variant === 'desktop' ? id : undefined}>
              {variant === 'mobile' ? <X size={20} aria-hidden="true" /> : <PanelLeftClose size={20} aria-hidden="true" />}
            </button>
          </>
        )}
      </div>

      <nav className="app-sidebar-navigation" aria-label="Điều hướng chính">
        <ul>
          {items.map(({ path, label, icon: Icon }) => (
            <li key={path}>
              <NavLink to={path} onClick={onNavigate} aria-label={label}
                className={({ isActive }) => `app-sidebar-link${isActive ? ' app-sidebar-link--active' : ''}`}>
                <Icon size={20} strokeWidth={2.1} aria-hidden="true" />
                {compact ? <span className="app-sidebar-tooltip" aria-hidden="true">{label}</span> : <span>{label}</span>}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <div className="app-sidebar-footer">
        <button type="button" className="app-sidebar-link" onClick={onLogout} aria-label="Đăng xuất">
          <LogOut size={20} aria-hidden="true" />
          {compact ? <span className="app-sidebar-tooltip" aria-hidden="true">Đăng xuất</span> : <span>Đăng xuất</span>}
        </button>
      </div>
    </aside>
  );
}
