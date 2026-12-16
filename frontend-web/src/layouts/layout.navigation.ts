import {
  Building2, CalendarDays, ClipboardList, Flame, LayoutDashboard, Map, TriangleAlert, Users,
  type LucideIcon,
} from 'lucide-react';
import { matchPath } from 'react-router-dom';
import { AUTH_ROUTE_ROLES, isRoleCode } from '../features/auth/authRouting';
import type { RoleCode } from '../types/pccc.types';

export interface LayoutNavigationItem {
  path: string;
  label: string;
  ownerLabel?: string;
  icon: LucideIcon;
  roles: readonly RoleCode[];
}

export interface LayoutBreadcrumb {
  label: string;
  to?: string;
}

export const LAYOUT_ROLE_LABELS: Record<RoleCode, string> = {
  ADMIN: 'Quản trị viên',
  LEADER: 'Lãnh đạo',
  INSPECTOR: 'Cán bộ kiểm tra',
  OWNER: 'Chủ cơ sở',
};

// Mirror the existing route groups; menu visibility never replaces authorization.
const navigation: readonly LayoutNavigationItem[] = [
  { path: '/dashboard', label: 'Tổng quan', icon: LayoutDashboard, roles: AUTH_ROUTE_ROLES.internal },
  { path: '/map', label: 'Bản đồ PCCC', icon: Map, roles: AUTH_ROUTE_ROLES.internal },
  { path: '/facilities', label: 'Cơ sở PCCC', ownerLabel: 'Cơ sở của tôi', icon: Building2, roles: AUTH_ROUTE_ROLES.facilities },
  { path: '/equipments', label: 'Thiết bị PCCC', icon: Flame, roles: AUTH_ROUTE_ROLES.facilities },
  { path: '/schedules', label: 'Lịch kiểm tra', icon: CalendarDays, roles: AUTH_ROUTE_ROLES.internal },
  { path: '/inspections', label: 'Biên bản kiểm tra', icon: ClipboardList, roles: AUTH_ROUTE_ROLES.internal },
  { path: '/violations-incidents', label: 'Vi phạm & Sự cố', icon: TriangleAlert, roles: AUTH_ROUTE_ROLES.facilities },
  { path: '/admin/users', label: 'Quản lý người dùng', icon: Users, roles: AUTH_ROUTE_ROLES.userManagement },
];

export function getLayoutNavigation(role: unknown): LayoutNavigationItem[] {
  if (!isRoleCode(role)) return [];
  return navigation.filter((item) => item.roles.includes(role)).map((item) => ({
    ...item,
    label: role === 'OWNER' ? item.ownerLabel ?? item.label : item.label,
  }));
}

export function getLayoutBreadcrumbs(pathname: string, role: unknown): LayoutBreadcrumb[] {
  if (!isRoleCode(role)) return [{ label: 'Trang hiện tại' }];
  const items = getLayoutNavigation(role);
  const home = role === 'OWNER' ? '/facilities' : '/dashboard';
  const homeLabel = role === 'OWNER' ? 'Cơ sở của tôi' : 'Tổng quan';
  const root: LayoutBreadcrumb = { label: homeLabel, to: home };
  const item = items.find(({ path }) => matchPath({ path, end: true }, pathname));

  if (item) return item.path === home ? [{ label: item.label }] : [root, { label: item.label }];
  if (matchPath('/facilities/:id', pathname)) {
    const facility: LayoutBreadcrumb = { label: role === 'OWNER' ? 'Cơ sở của tôi' : 'Cơ sở PCCC', to: '/facilities' };
    return [...(role === 'OWNER' ? [] : [root]), facility, { label: 'Chi tiết cơ sở' }];
  }
  if (role !== 'OWNER' && matchPath('/inspections/:scheduleId', pathname)) {
    return [root, { label: 'Lịch kiểm tra', to: '/schedules' }, { label: 'Thực hiện kiểm tra' }];
  }
  if (role !== 'OWNER' && matchPath('/inspections/detail/:inspectionId', pathname)) {
    return [root, { label: 'Biên bản kiểm tra', to: '/inspections' }, { label: 'Chi tiết biên bản' }];
  }
  return [root, { label: 'Trang hiện tại' }];
}
