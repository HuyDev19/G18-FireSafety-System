import { useCallback, useEffect, useRef, useState } from 'react';
import { Info } from 'lucide-react';
import { button, dateText } from './Controls';
import { EvidenceLightbox } from './EvidenceLightbox';
import { uploadPhotoGuide } from './remediation/remediationTypes';
import { roleLabels } from './violations.types';
import type { Evidence } from './violations.types';

export const submitter = (item: Evidence) =>
  `${item.uploadedBy.fullName || 'Người nộp chưa có họ tên'} · ${roleLabels[item.uploadedByRole]}`;

export function EvidenceGallery({
  items,
  started,
  refreshing,
  refresh,
  showUploadHint = false,
  showSubmitter = false,
}: {
  items: Evidence[];
  started: number;
  refreshing: boolean;
  refresh: () => void;
  showUploadHint?: boolean;
  showSubmitter?: boolean;
}) {
  const [now, setNow] = useState(Date.now);
  const [activeId, setActiveId] = useState<string>();
  const [broken, setBroken] = useState<string[]>([]);
  const retried = useRef(new Set<string>());
  const requested = useRef(0);
  const selected = items.find(item => item.id === activeId);

  const renew = useCallback(() => {
    if (refreshing || requested.current === started) return;
    requested.current = started;
    refresh();
  }, [started, refreshing, refresh]);

  useEffect(() => {
    setBroken([]);
  }, [started]);

  useEffect(() => {
    if (!items.length) return;
    const timer = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, [items]);

  useEffect(() => {
    if (items.some(item => now >= started + Math.max(1, item.expiresInSeconds - 5) * 1000)) {
      renew();
    }
  }, [items, now, started, renew]);

  function openLightbox(item: Evidence) {
    const expired = Date.now() >= started + Math.max(1, item.expiresInSeconds - 5) * 1000;
    if (expired) renew();
    setActiveId(item.id);
  }

  function handleFailed(id: string, view: string) {
    if (refreshing || requested.current === started) return;
    if (!retried.current.has(view)) {
      retried.current.add(view);
      renew();
    } else {
      setBroken(ids => (ids.includes(id) ? ids : [...ids, id]));
    }
  }

  function handleManualReload(id: string, view: string) {
    retried.current.delete(view);
    setBroken(ids => ids.filter(item => item !== id));
    renew();
  }

  return (
    <section className="space-y-3" aria-label="Ảnh minh chứng khắc phục">
      <div className="space-y-1">
        <h3 className="font-bold text-slate-900">Ảnh minh chứng khắc phục ({items.length})</h3>
        {showUploadHint && (
          <p className="flex items-start gap-1.5 text-xs text-slate-600">
            <Info aria-hidden="true" size={14} className="mt-0.5 shrink-0 text-slate-500" />
            <span>{uploadPhotoGuide}</span>
          </p>
        )}
      </div>

      {!items.length && <p className="text-sm text-slate-600">Chưa có ảnh minh chứng.</p>}

      {items.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-4">
          {items.map((item) => {
            const view = `${item.id}/thumbnail`;
            const isBroken = broken.includes(item.id);
            const localFile = /^https?:\/\/[^/]+\/api\/storage\/local\//i.test(item.presignedUrl);

            return (
              <li key={item.id} className="min-w-0 overflow-hidden rounded-md border border-slate-200 bg-white">
                {isBroken ? (
                  <div role="alert" className="flex aspect-[4/3] flex-col items-center justify-center gap-2 bg-slate-50 p-2 text-center text-xs">
                    <p className="line-clamp-2 text-slate-700">Chưa tải được ảnh.</p>
                    <button
                      type="button"
                      className={button}
                      onClick={() => handleManualReload(item.id, view)}
                    >
                      Tải lại
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="block aspect-[4/3] w-full overflow-hidden bg-slate-100"
                    aria-label={`Xem ảnh lớn ${item.fileName}`}
                    onClick={() => openLightbox(item)}
                  >
                    <img
                      key={`${item.id}-${started}`}
                      src={item.presignedUrl}
                      crossOrigin={localFile ? 'anonymous' : undefined}
                      referrerPolicy="no-referrer"
                      alt={item.fileName}
                      onLoad={() => retried.current.delete(view)}
                      onError={() => handleFailed(item.id, view)}
                      className="h-full w-full object-cover"
                    />
                  </button>
                )}
                <div className="space-y-0.5 p-2.5 text-xs">
                  <p className="truncate font-medium text-slate-900" title={item.fileName}>
                    {item.fileName}
                  </p>
                  <p className="text-slate-600">{dateText(item.uploadedAt)}</p>
                  {showSubmitter && (
                    <p className="truncate text-slate-600" title={`Người nộp: ${submitter(item)}`}>
                      Người nộp: {submitter(item)}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {selected && (
        <EvidenceLightbox
          items={items}
          activeId={selected.id}
          started={started}
          refreshing={refreshing}
          broken={broken.includes(selected.id)}
          onSelect={setActiveId}
          onClose={() => setActiveId(undefined)}
          onImageLoaded={(id) => retried.current.delete(`${id}/large`)}
          onImageError={(id) => handleFailed(id, `${id}/large`)}
          onManualReload={(id) => handleManualReload(id, `${id}/large`)}
        />
      )}
    </section>
  );
}
