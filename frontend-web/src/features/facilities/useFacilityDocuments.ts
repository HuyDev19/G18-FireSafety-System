import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuthStore } from '../../stores/useAuthStore';
import { hasAuthenticatedSession } from '../auth/authRouting';
import { getFacilityDocuments, normalizeDocumentsError } from './documents.api';
import { DocumentsApiError } from './documents.types';
import type { DocumentsPagination, DocumentsQuery, FacilityDocument } from './documents.types';

/** The list deliberately drops signed URLs and storage metadata before committing React state. */
export type DocumentListItem = Pick<FacilityDocument, 'id' | 'facilityId' | 'title' | 'docType' | 'docNumber'
  | 'issuedDate' | 'expiresAt' | 'issuingAuthority' | 'version' | 'expiryStatus' | 'mimeType' | 'fileSize'>;
export interface DocumentsListPage { data: DocumentListItem[]; meta: DocumentsPagination }
export function useDocumentsSession() {
  const { user, token, refreshToken, isMfaAuthenticated } = useAuthStore();
  const scope = JSON.stringify(user);
  return useMemo(() => ({ user, token, refreshToken, isMfaAuthenticated, scope }),
    [user, token, refreshToken, isMfaAuthenticated, scope]);
}
export function currentSession(owner: ReturnType<typeof useDocumentsSession>): boolean {
  const now = useAuthStore.getState();
  return hasAuthenticatedSession(now) && now.user === owner.user && now.token === owner.token
    && now.refreshToken === owner.refreshToken && now.isMfaAuthenticated === owner.isMfaAuthenticated
    && JSON.stringify(now.user) === owner.scope;
}
interface Resource {
  status: 'idle' | 'loading' | 'success' | 'empty' | 'error' | 'canceled';
  data: DocumentsListPage | null;
  error: DocumentsApiError | null;
  refreshing: boolean;
}
export function useFacilityDocuments(facilityId: string, query: DocumentsQuery = {}, enabled = false, navigationKey = '') {
  const owner = useDocumentsSession();
  const { page = 1, limit = 20, search, docType, expiryStatus, expiringWithinDays, includeExpired } = query;
  const params = useMemo(() => ({ page, limit, search, docType, expiryStatus, expiringWithinDays, includeExpired }),
    [page, limit, search, docType, expiryStatus, expiringWithinDays, includeExpired]);
  const key = JSON.stringify([facilityId, navigationKey, params]);
  const [attempt, setAttempt] = useState(0);
  const [sessionVersion, setSessionVersion] = useState(0);
  const [requestVersion, setRequestVersion] = useState(0);
  const [dataRevision, setDataRevision] = useState(0);
  const generation = useRef(0);
  const active = useRef<AbortController | null>(null);
  const refreshPending = useRef(false);
  const [snapshot, setSnapshot] = useState<{
    key: string; owner: typeof owner; attempt: number; resource: Resource;
  } | null>(null);
  const allowed = enabled && currentSession(owner);

  useEffect(() => {
    refreshPending.current = false;
    if (!allowed) { setSnapshot(null); return; }
    const controller = new AbortController(), requestId = ++generation.current;
    active.current = controller;
    const current = () => active.current === controller && generation.current === requestId
      && !controller.signal.aborted && currentSession(owner);
    setRequestVersion((value) => value + 1);
    const unsubscribe = useAuthStore.subscribe(() => {
      if (!currentSession(owner)) {
        controller.abort();
        if (active.current === controller) {
          generation.current++;
          active.current = null;
          setSnapshot(null);
          setSessionVersion((value) => value + 1);
        }
      }
    });
    setSnapshot((previous) => ({ key, owner, attempt, resource: {
      status: 'loading', error: null, refreshing: !!(previous?.key === key && previous.owner === owner && previous.resource.data),
      data: previous?.key === key && previous.owner === owner ? previous.resource.data : null,
    } }));
    // Defer dispatch one task: StrictMode's rehearsal cleanup cancels it before HTTP starts.
    const timer = window.setTimeout(() => {
      if (!current()) return;
      void getFacilityDocuments(facilityId, params, controller.signal).then((response) => {
        if (!current()) return;
        const data: DocumentsListPage = { meta: { ...response.meta }, data: response.data.map((row) => ({
          id: row.id, facilityId: row.facilityId, title: row.title, docType: row.docType, docNumber: row.docNumber,
          issuedDate: row.issuedDate, expiresAt: row.expiresAt, issuingAuthority: row.issuingAuthority,
          version: row.version, expiryStatus: row.expiryStatus, mimeType: row.mimeType, fileSize: row.fileSize,
        })) };
        setDataRevision((value) => value + 1);
        setSnapshot({ key, owner, attempt, resource: { status: data.data.length ? 'success' : 'empty', data, error: null, refreshing: false } });
      }, (error: unknown) => {
        if (!current()) return;
        const normalized = normalizeDocumentsError(error);
        setSnapshot((previous) => ({ key, owner, attempt, resource: {
          status: normalized.code === 'CANCELED' ? 'canceled' : 'error', error: normalized, refreshing: false,
          data: ['UNAUTHORIZED', 'FORBIDDEN', 'NOT_FOUND', 'CANCELED'].includes(normalized.code) ? null
            : previous?.key === key && previous.owner === owner ? previous.resource.data : null,
        } }));
      }).finally(() => { if (active.current === controller) active.current = null; });
    }, 0);
    return () => {
      window.clearTimeout(timer);
      unsubscribe();
      controller.abort();
      if (active.current === controller) active.current = null;
    };
  }, [allowed, key, facilityId, params, owner, attempt, sessionVersion]);

  const same = snapshot?.key === key && snapshot.owner === owner && currentSession(owner);
  const resource: Resource = !enabled ? { status: 'idle', data: null, error: null, refreshing: false }
    : !currentSession(owner) ? { status: 'error', data: null, error: new DocumentsApiError('UNAUTHORIZED'), refreshing: false }
    : same && snapshot.attempt === attempt ? snapshot.resource
    : { status: 'loading', data: same ? snapshot.resource.data : null, error: null, refreshing: !!(same && snapshot.resource.data) };
  const refresh = useCallback(() => {
    if (!enabled || !currentSession(owner) || refreshPending.current) return;
    refreshPending.current = true;
    generation.current++;
    setAttempt((value) => value + 1);
  }, [enabled, owner]);
  return { ...resource, refresh, retry: refresh, requestVersion, dataRevision };
}
