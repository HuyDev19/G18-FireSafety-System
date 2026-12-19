import { useEffect, useState } from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { readDocumentBlob } from './documents.storage';
import type { DocumentMimeType } from './documents.types';

export function FacilityDocumentPreview({ title, mimeType, media, mediaError, onRefresh }: {
  title: string; mimeType: DocumentMimeType; media: { url: string; deadline: number } | null;
  mediaError: string; onRefresh: () => void;
}) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | null = null;
    setPreviewUrl(null);
    setFailed(false);
    setLoading(!!media);
    if (media && media.deadline > Date.now()) {
      void readDocumentBlob(media.url, mimeType, controller.signal).then((blob) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setPreviewUrl(objectUrl);
      }, () => {
        if (!controller.signal.aborted) setFailed(true);
      }).finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    } else if (media) {
      setFailed(true);
      setLoading(false);
    }
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [media, mimeType]);
  return <section className="documents-preview" aria-label="Xem trước tệp hồ sơ">
    <h3>Tệp đính kèm</h3>
    {!media ? <p role="status">{mediaError || 'Chưa có bản xem trước.'}</p>
      : failed ? <p role="alert">Không thể xác minh hoặc đọc tệp an toàn. Hãy lấy liên kết mới hoặc liên hệ quản trị viên về cấu hình Storage/CORS.</p>
      : loading ? <p role="status">Đang xác minh và tải tệp xem trước…</p>
      : previewUrl && mimeType === 'application/pdf' ? <p>
        <a className="documents-button" href={previewUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
          <ExternalLink size={18} strokeWidth={1.75} aria-hidden="true" />Mở PDF đã xác minh trong tab mới
        </a>
      </p>
      : previewUrl ? <img src={previewUrl} alt={'Bản xem trước hồ sơ: ' + title}
        onError={() => setFailed(true)} /> : null}
    <button type="button" className="documents-button" onClick={onRefresh}><RefreshCw size={18} strokeWidth={1.75} aria-hidden="true" />Lấy liên kết xem mới</button>
  </section>;
}
