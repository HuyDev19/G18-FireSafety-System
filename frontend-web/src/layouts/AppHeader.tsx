import type { RefObject } from 'react';
import { ChevronRight, KeyRound, Menu } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { isRoleCode } from '../features/auth/authRouting';
import type { UserProfile } from '../types/pccc.types';
import { getLayoutBreadcrumbs, LAYOUT_ROLE_LABELS } from './layout.navigation';

export interface AppHeaderProps {
  user: UserProfile | null;
  mobileMenuId: string;
  mobileMenuOpen: boolean;
  menuButtonRef: RefObject<HTMLButtonElement>;
  onOpenMenu: () => void;
  /** Show only when the integrating page supplies its existing password action. */
  onChangePassword?: () => void;
}

export function AppHeader({
  user, mobileMenuId, mobileMenuOpen, menuButtonRef, onOpenMenu, onChangePassword,
}: AppHeaderProps) {
  const { pathname } = useLocation();
  const breadcrumbs = getLayoutBreadcrumbs(pathname, user?.role);
  const fullName = user?.fullName?.trim() || 'Người dùng';
  const roleLabel = isRoleCode(user?.role) ? LAYOUT_ROLE_LABELS[user.role] : 'Chưa xác định vai trò';
  const initials = Array.from(fullName).slice(0, 1).join('').toLocaleUpperCase('vi-VN');

  return (
    <header className="app-header">
      <button ref={menuButtonRef} type="button" className="app-header-menu app-header-action"
        onClick={onOpenMenu} aria-label="Mở menu điều hướng" aria-expanded={mobileMenuOpen}
        aria-controls={mobileMenuId} aria-haspopup="dialog">
        <Menu size={22} aria-hidden="true" />
      </button>
      <nav className="app-header-breadcrumb" aria-label="Đường dẫn điều hướng">
        <ol>
          {breadcrumbs.map(({ label, to }, index) => (
            <li key={`${label}-${index}`}>
              {index > 0 && <ChevronRight size={14} aria-hidden="true" />}
              {to ? <Link to={to} title={label}>{label}</Link> : <span aria-current="page" title={label}>{label}</span>}
            </li>
          ))}
        </ol>
      </nav>
      <div className="app-header-account">
        <span className="app-header-avatar" aria-hidden="true">{initials}</span>
        <div className="app-header-account-copy">
          <p className="app-header-name" title={fullName}>{fullName}</p>
          <p className="app-header-role">{roleLabel}</p>
        </div>
        {onChangePassword && (
          <button type="button" className="app-header-action" onClick={onChangePassword}
            aria-label="Đổi mật khẩu" title="Đổi mật khẩu">
            <KeyRound size={19} aria-hidden="true" />
          </button>
        )}
      </div>
    </header>
  );
}
