import type { DocumentMimeType } from './documents.types';
import { DOCUMENT_MAX_BYTES } from './documents.types';

export class DocumentStorageError extends Error {}
/** Deployment-owned, public configuration. Never learn trusted origins from an API response. */
export function trustedDocumentOrigins(): string[] {
  const configured: unknown = import.meta.env.VITE_DOCUMENT_STORAGE_ORIGINS;
  const isDevelopment = import.meta.env.DEV;
  // Match the repository's local-storage and MinIO defaults; deployed builds require explicit origins.
  const values = typeof configured === 'string' && configured.trim()
    ? configured.split(',')
    : isDevelopment ? ['http://localhost:3000', 'http://localhost:9000'] : [];
  const allowHttp = isDevelopment || (import.meta.env.VITE_DOCUMENT_STORAGE_ALLOW_HTTP === 'true'
    && typeof window !== 'undefined' && window.location.protocol === 'http:');
  try {
    const origins = values.map((entry) => {
      const value = entry.trim(), url = new URL(value);
      if (url.username || url.password || url.search || url.hash || url.pathname !== '/'
        || (url.protocol !== 'https:' && !(allowHttp && url.protocol === 'http:'))) throw new Error();
      return url.origin;
    });
    return [...new Set(origins)];
  } catch { return []; }
}
export function trustedDocumentUrl(value: string): string {
  const origins = trustedDocumentOrigins();
  if (!origins.length) throw new DocumentStorageError('Chưa cấu hình địa chỉ lưu tệp tin cậy. Vui lòng liên hệ quản trị viên.');
  try {
    if (!value || /[\s\u0000-\u001f\u007f]/.test(value)) throw new Error();
    const url = new URL(value);
    if (!origins.includes(url.origin) || url.username || url.password || url.hash
      || !['https:', 'http:'].includes(url.protocol)) throw new Error();
    // Return the original bytes: changing percent escapes or query order can invalidate the signature.
    return value;
  } catch { throw new DocumentStorageError('Địa chỉ tệp chưa được xác minh an toàn. Vui lòng liên hệ quản trị viên.'); }
}
/** Fetch rejects redirects before following them; Storage must serve the signed URL directly. */
export async function readDocumentBlob(value: string, mimeType: DocumentMimeType, signal: AbortSignal): Promise<Blob> {
  const url = trustedDocumentUrl(value);
  const expectedOrigin = new URL(url).origin;
  const controller = new AbortController();
  let timedOut = false;
  const abort = () => controller.abort();
  const timeout = window.setTimeout(() => { timedOut = true; controller.abort(); }, 15000);
  if (signal.aborted) controller.abort();
  else signal.addEventListener('abort', abort, { once: true });
  try {
    const response = await fetch(url, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      headers: { Accept: mimeType },
      signal: controller.signal,
    });
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    if (response.redirected || !response.ok) {
      throw new DocumentStorageError('Chưa thể xác minh nội dung tệp từ bộ lưu trữ.');
    }
    const finalUrl = trustedDocumentUrl(response.url);
    if (new URL(finalUrl).origin !== expectedOrigin) {
      throw new DocumentStorageError('Địa chỉ phản hồi tệp không khớp với liên kết đã xác minh.');
    }
    if (response.headers.get('Content-Type')?.split(';')[0].trim() !== mimeType) {
      throw new DocumentStorageError('Loại nội dung tệp không khớp với hồ sơ.');
    }
    const contentLength = response.headers.get('Content-Length');
    if (contentLength !== null && (!/^\d+$/.test(contentLength) || Number(contentLength) > DOCUMENT_MAX_BYTES)) {
      throw new DocumentStorageError('Tệp vượt quá dung lượng cho phép.');
    }
    if (!response.body) throw new DocumentStorageError('Không thể đọc nội dung tệp.');
    const reader = response.body.getReader(), chunks: ArrayBuffer[] = [];
    let size = 0;
    try {
      while (true) {
        const { done, value: chunk } = await reader.read();
        if (done) break;
        size += chunk.byteLength;
        if (size > DOCUMENT_MAX_BYTES) {
          await reader.cancel();
          throw new DocumentStorageError('Tệp vượt quá dung lượng cho phép.');
        }
        const copy = new ArrayBuffer(chunk.byteLength);
        new Uint8Array(copy).set(chunk);
        chunks.push(copy);
      }
    } finally { reader.releaseLock(); }
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    if (!size) throw new DocumentStorageError('Tệp không có nội dung.');
    return new Blob(chunks, { type: mimeType });
  } catch (error) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    if (timedOut) throw new DocumentStorageError('Yêu cầu đọc tệp đã hết thời gian chờ.');
    if (error instanceof DocumentStorageError) throw error;
    throw new DocumentStorageError('Không thể đọc tệp an toàn. Kiểm tra liên kết hết hạn hoặc chính sách CORS của Storage.');
  } finally {
    window.clearTimeout(timeout);
    signal.removeEventListener('abort', abort);
  }
}
