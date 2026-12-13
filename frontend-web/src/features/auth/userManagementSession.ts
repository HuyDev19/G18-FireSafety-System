import { useAuthStore } from '../../stores/useAuthStore';
import type { AuthState } from '../../stores/useAuthStore';

/** A result belongs to one authenticated session, including its MFA state. */
export function isManagementSessionCurrent(session: AuthState): boolean {
  const current = useAuthStore.getState();
  return Boolean(session.token && session.user && session.isMfaAuthenticated &&
    !session.user.mustChangePassword && current.token === session.token &&
    current.refreshToken === session.refreshToken && current.user === session.user &&
    current.isMfaAuthenticated === session.isMfaAuthenticated);
}
