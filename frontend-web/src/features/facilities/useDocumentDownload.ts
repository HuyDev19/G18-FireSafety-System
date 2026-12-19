import { useEffect, useRef, useState } from 'react';
import { useAuthStore } from '../../stores/useAuthStore';
import { getDocumentDownload, normalizeDocumentsError } from './documents.api';
import { suggestedDocumentFilename } from './documents.presentation';
import { currentSession, useDocumentsSession } from './useFacilityDocuments';
import { DocumentStorageError, readDocumentBlob, trustedDocumentOrigins, trustedDocumentUrl } from './documents.storage';
import type { DocumentsApiError } from './documents.types';

export function useDocumentDownload(facilityId: string, documentId: string, onDenied: (error: DocumentsApiError) => void, enabled = true) {
  const owner = useDocumentsSession();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const active = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  const timers = useRef<number[]>([]);
  const blobs = useRef(new Set<string>());
  useEffect(() => {
    mounted.current = true;
    const clear = () => {
      active.current?.abort(); active.current = null;
      timers.current.forEach(window.clearTimeout); timers.current = [];
      blobs.current.forEach(URL.revokeObjectURL); blobs.current.clear();
    };
    const unsubscribe = useAuthStore.subscribe(() => {
      if (!currentSession(owner)) { clear(); setPending(false); setMessage(''); setError(''); }
    });
    setPending(false); setMessage(''); setError('');
    return () => { mounted.current = false; unsubscribe(); clear(); };
  }, [facilityId, documentId, owner, enabled]);
  const valid = (controller: AbortController) => enabled && mounted.current && active.current === controller && !controller.signal.aborted && currentSession(owner);
  async function download() {
    if (!enabled || active.current || !mounted.current || !currentSession(owner)) return;
    timers.current.forEach(window.clearTimeout); timers.current = [];
    blobs.current.forEach(URL.revokeObjectURL); blobs.current.clear();
    setMessage(''); setError('');
    const hasTrustedOrigin = trustedDocumentOrigins().length > 0;
    const controller = new AbortController(); active.current = controller;
    setPending(true);
    const start = Date.now();
    let stage: 'grant' | 'storage' = 'grant';
    try {
      const result = await getDocumentDownload(facilityId, documentId, controller.signal);
      if (!valid(controller)) return;
      const url = trustedDocumentUrl(result.downloadUrl), deadline = start + result.expiresInSeconds * 1000;
      if (deadline <= Date.now()) throw new DocumentStorageError('Liên kết tải tệp đã hết hạn. Vui lòng thử lại.');
      stage = 'storage';
      try {
        const blob = await readDocumentBlob(url, result.mimeType, controller.signal);
        if (!valid(controller)) return;
        const localUrl = URL.createObjectURL(blob); blobs.current.add(localUrl);
        const link = document.createElement('a');
        link.href = localUrl; link.download = suggestedDocumentFilename(result.title, result.mimeType); link.rel = 'noopener noreferrer'; link.referrerPolicy = 'no-referrer';
        document.body.append(link); link.click(); link.remove();
        timers.current.push(window.setTimeout(() => { URL.revokeObjectURL(localUrl); blobs.current.delete(localUrl); }, 1000));
        setMessage('Đã chuyển tệp tới trình duyệt. Vui lòng kiểm tra danh sách tải xuống.');
      } catch (storageFailure) {
        if (!valid(controller)) return;
        if (deadline <= Date.now()) throw new DocumentStorageError('Liên kết tải tệp đã hết hạn. Vui lòng lấy liên kết mới.');
        setError(storageFailure instanceof DocumentStorageError
          ? storageFailure.message
          : 'Không thể tải tệp an toàn. Kiểm tra liên kết hết hạn hoặc chính sách CORS của Storage.');
      }
    } catch (failure) {
      if (!valid(controller)) return;
      if (failure instanceof DocumentStorageError) setError(failure.message);
      else if (stage === 'grant') {
        const normalized = normalizeDocumentsError(failure);
        setError(!hasTrustedOrigin && normalized.code === 'UNTRUSTED_STORAGE_ORIGIN'
          ? 'Chưa cấu hình địa chỉ lưu tệp tin cậy. Vui lòng liên hệ quản trị viên.'
          : normalized.message);
        if (['UNAUTHORIZED', 'FORBIDDEN', 'NOT_FOUND'].includes(normalized.code)) onDenied(normalized);
      } else setError('Chưa thể đọc tệp. Vui lòng lấy liên kết mới rồi thử lại.');
    } finally {
      if (valid(controller)) setPending(false);
      if (active.current === controller) active.current = null;
    }
  }
  return { pending, message, error, download };
}
