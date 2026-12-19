import { hasAuthenticatedSession, isRoleCode } from '../auth/authRouting';
import { useAuthStore, type AuthState } from '../../stores/useAuthStore';
import type { UserProfile } from '../../types/pccc.types';
import type { FacilityViolation, ViolationEvidence } from './facilityViolations.types';

export interface ViolationAccessContext {
  facilityId: string;
  ownerUserId: string | null;
  /** Only mark confirmed after an authorized facility request; do not guess area membership. */
  inspectorAccess: 'confirmed' | 'denied' | 'unknown';
}
/** UI affordance only. The Backend still authorizes the current record on every request. */
export function canUploadViolationEvidence(user: Pick<UserProfile, 'id' | 'role'> | null,
  violation: Pick<FacilityViolation, 'facilityId' | 'status'>, scope: ViolationAccessContext): boolean {
  if (!user || !isRoleCode(user.role) || !user.id || scope.facilityId !== violation.facilityId
    || !['OPEN', 'OVERDUE', 'FIXING'].includes(violation.status)) return false;
  if (user.role === 'ADMIN') return true;
  if (user.role === 'OWNER') return scope.ownerUserId === user.id;
  return user.role === 'INSPECTOR' && scope.inspectorAccess === 'confirmed';
}
export function visibleViolationEvidences(evidences: readonly ViolationEvidence[], role: unknown): ViolationEvidence[] {
  if (!isRoleCode(role)) return [];
  return evidences.filter((entry) => role !== 'OWNER'
    || entry.accessLevel === 'OFFICER_AND_OWNER' || entry.accessLevel === 'PUBLIC_AUDIT');
}
export type ViolationSession = Pick<AuthState, 'user' | 'token' | 'refreshToken' | 'isMfaAuthenticated'> & { scope: string };
export function captureViolationSession(): ViolationSession {
  const { user, token, refreshToken, isMfaAuthenticated } = useAuthStore.getState();
  return { user, token, refreshToken, isMfaAuthenticated, scope: JSON.stringify(user) };
}
export function isViolationSessionCurrent(owner: ViolationSession): boolean {
  const current = useAuthStore.getState();
  return hasAuthenticatedSession(current) && current.user === owner.user && current.token === owner.token
    && current.refreshToken === owner.refreshToken && current.isMfaAuthenticated === owner.isMfaAuthenticated
    && JSON.stringify(current.user) === owner.scope;
}
