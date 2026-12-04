import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useAuthStore } from '../stores/useAuthStore';
import { AppHeader } from './AppHeader';
import { AppSidebar } from './AppSidebar';
import './appLayout.css';

export interface AppLayoutProps {
  /** Optional existing action; this shell does not own password requests or modals. */
  onChangePassword?: () => void;
}

/** Mount inside ProtectedRoute, on business routes only. */
export function AppLayout({ onChangePassword }: AppLayoutProps) {
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const location = useLocation();
  const instanceId = useId();
  const mobileMenuId = `app-mobile-menu-${instanceId}`;
  const contentId = `app-content-${instanceId}`;
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const mainRef = useRef<HTMLElement>(null);

  // Covers navigation outside the drawer too (e.g. browser Back).
  useEffect(() => { setMobileMenuOpen(false); }, [location]);

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1024px)');
    const handleViewport = () => { if (desktop.matches) setMobileMenuOpen(false); };
    desktop.addEventListener('change', handleViewport);
    return () => desktop.removeEventListener('change', handleViewport);
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previousOverflow = document.body.style.overflow;
    // Native modal dialog makes the rest of the page inert and contains keyboard focus.
    dialog.showModal();
    document.body.style.overflow = 'hidden';
    dialog.querySelector<HTMLButtonElement>('button')?.focus();
    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
      const trigger = menuButtonRef.current;
      if (trigger?.isConnected && trigger.getClientRects().length) trigger.focus({ preventScroll: true });
      else mainRef.current?.focus({ preventScroll: true });
    };
  }, [mobileMenuOpen]);

  function handleDrawerKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== 'Tab') return;
    const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not([disabled]), a[href]'))
      .filter((element) => element.getClientRects().length > 0);
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  function signOut() {
    setMobileMenuOpen(false);
    // ProtectedRoute owns redirecting after session removal.
    logout();
  }

  return (
    <div className={`app-layout${collapsed ? ' app-layout--collapsed' : ''}`}>
      <a className="app-layout-skip" href={`#${contentId}`}>Đến nội dung chính</a>
      <AppSidebar id={`app-desktop-sidebar-${instanceId}`} role={user?.role} collapsed={collapsed}
        onToggleCollapsed={() => setCollapsed((value) => !value)} onLogout={signOut} />

      <div className="app-layout-body">
        <AppHeader user={user} mobileMenuId={mobileMenuId} mobileMenuOpen={mobileMenuOpen}
          menuButtonRef={menuButtonRef} onOpenMenu={() => setMobileMenuOpen(true)} onChangePassword={onChangePassword} />
        <main ref={mainRef} id={contentId} className="app-layout-content" tabIndex={-1}>
          <Outlet />
        </main>
      </div>

      <dialog ref={dialogRef} id={mobileMenuId} className="app-layout-drawer" aria-label="Menu điều hướng" onKeyDown={handleDrawerKeyDown}
        onCancel={(event) => { event.preventDefault(); setMobileMenuOpen(false); }}
        onClose={() => setMobileMenuOpen(false)}
        onClick={(event) => { if (event.target === event.currentTarget) setMobileMenuOpen(false); }}>
        <AppSidebar id={`app-mobile-sidebar-${instanceId}`} role={user?.role} variant="mobile"
          onClose={() => setMobileMenuOpen(false)} onNavigate={() => setMobileMenuOpen(false)} onLogout={signOut} />
      </dialog>
    </div>
  );
}
