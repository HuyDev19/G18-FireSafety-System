import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuthStore } from '../../stores/useAuthStore';
import { getDocument, normalizeDocumentsError } from './documents.api';
import { currentSession, useDocumentsSession, type DocumentListItem } from './useFacilityDocuments';
import { trustedDocumentUrl } from './documents.storage';
import type { DocumentsApiError } from './documents.types';

interface DetailState {
  data: DocumentListItem | null;
  media: { url: string; deadline: number } | null;
  mediaError: string;
  error: DocumentsApiError | null;
}
const empty: DetailState = { data: null, media: null, mediaError: '', error: null };
export function useDocumentDetail(facilityId: string, documentId: string) {
  const owner = useDocumentsSession();
  const key = facilityId + '/' + documentId;
  const [attempt, setAttempt] = useState(0);
  const [snapshot, setSnapshot] = useState<{ key: string; owner: typeof owner; attempt: number; value: DetailState } | null>(null);
  const active = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const mounted = useRef(false);
  const [loading, setLoading] = useState(true);
  const expire = useRef<number>();
  useEffect(() => {
    mounted.current = true;
    const controller = new AbortController(), requestId = ++generation.current;
    active.current = controller;
    const valid = () => mounted.current && !controller.signal.aborted && generation.current === requestId && currentSession(owner);
    const unsubscribe = useAuthStore.subscribe(() => {
      if (!currentSession(owner)) {
        controller.abort();
        setSnapshot(null);
        setLoading(false);
      }
    });
    setSnapshot(null);
    setLoading(true);
    const start = Date.now();
    const timer = window.setTimeout(() => {
      if (!valid()) return;
      void getDocument(facilityId, documentId, controller.signal).then((result) => {
        if (!valid()) return;
        const { presignedUrl, expiresInSeconds, facility: _facility, ...metadata } = result;
        let media: DetailState['media'] = null, mediaError = '';
        if (!presignedUrl || expiresInSeconds === null) {
          mediaError = 'Chưa thể xác minh liên kết xem tệp. Vui lòng liên hệ quản trị viên.';
        } else {
          try {
            const url = trustedDocumentUrl(presignedUrl), deadline = start + expiresInSeconds * 1000;
            if (deadline <= Date.now()) throw new Error('Liên kết xem tệp đã hết hạn. Vui lòng lấy liên kết mới.');
            media = { url, deadline };
            expire.current = window.setTimeout(() => {
              if (valid()) setSnapshot((previous) => previous && ({ ...previous, value: { ...previous.value, media: null,
                mediaError: 'Liên kết xem tệp đã hết hạn. Vui lòng lấy liên kết mới.' } }));
            }, deadline - Date.now());
          } catch (error) { mediaError = error instanceof Error ? error.message : 'Chưa thể xem trực tiếp tệp hồ sơ.'; }
        }
        setSnapshot({ key, owner, attempt, value: { data: metadata, media, mediaError, error: null } });
      }, (error: unknown) => {
        if (valid()) setSnapshot({ key, owner, attempt, value: { ...empty, error: normalizeDocumentsError(error) } });
      }).finally(() => { if (valid()) setLoading(false); if (active.current === controller) active.current = null; });
    }, 0);
    return () => {
      mounted.current = false;
      window.clearTimeout(timer);
      window.clearTimeout(expire.current);
      unsubscribe(); controller.abort();
      if (active.current === controller) active.current = null;
    };
  }, [facilityId, documentId, key, owner, attempt]);
  const retry = useCallback(() => {
    if (!mounted.current || active.current || !currentSession(owner)) return;
    generation.current++;
    setAttempt((n) => n + 1);
  }, [owner]);
  const deny = useCallback((error: DocumentsApiError) => {
    generation.current++;
    active.current?.abort(); active.current = null;
    window.clearTimeout(expire.current);
    setLoading(false);
    setSnapshot({ key, owner, attempt, value: { ...empty, error } });
  }, [key, owner, attempt]);
  const same = snapshot?.key === key && snapshot.owner === owner && snapshot.attempt === attempt && currentSession(owner);
  return { ...(same ? snapshot.value : empty), loading: currentSession(owner) && (loading || (!same && !snapshot)), retry, deny };
}
