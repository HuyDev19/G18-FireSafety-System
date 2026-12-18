import { useEffect, useId, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { useDocumentsSession, useFacilityDocuments } from './useFacilityDocuments';
import { FacilityDocumentsFilters } from './FacilityDocumentsFilters';
import { FacilityDocumentsList } from './FacilityDocumentsList';
import { FacilityDocumentDetailDialog } from './FacilityDocumentDetailDialog';
import { canRetryDocuments, documentNumberFormat } from './documents.presentation';
import type { DocumentType, DocumentExpiryStatus } from './documents.types';
import './facility-documents.css';

export interface FacilityDocumentsPanelProps { facilityId: string; active?: boolean; navigationKey?: string }
/** Independently mountable; the integrating tab must explicitly activate fetching. */
export function FacilityDocumentsPanel({ facilityId, active = false, navigationKey = '' }: FacilityDocumentsPanelProps) {
  const owner = useDocumentsSession();
  const boundary = useRef({ owner, facilityId, navigationKey, revision: 0 });
  if (boundary.current.owner !== owner || boundary.current.facilityId !== facilityId || boundary.current.navigationKey !== navigationKey) {
    boundary.current = { owner, facilityId, navigationKey, revision: boundary.current.revision + 1 };
  }
  // Session/facility changes clear query drafts too, without putting credentials into a React key.
  return <DocumentsContent key={boundary.current.revision} facilityId={facilityId} active={active} navigationKey={navigationKey} />;
}
function DocumentsContent({ facilityId, active, navigationKey }: Required<FacilityDocumentsPanelProps>) {
  const id = useId();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  useEffect(() => { if (!active) setSelectedId(null); }, [active]);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const panel = useRef<HTMLElement>(null);
  const [search, setSearch] = useState('');
  const [committedSearch, setCommittedSearch] = useState('');
  const [composing, setComposing] = useState(false);
  const [filters, setFilters] = useState<{ docType: DocumentType | ''; expiryStatus: DocumentExpiryStatus | ''; page: number }>({ docType: '', expiryStatus: '', page: 1 });
  useEffect(() => {
    if (!active || composing) return;
    const timer = window.setTimeout(() => setCommittedSearch(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [active, search, composing]);
  const pendingSearch = composing || search.trim() !== committedSearch;
  const list = useFacilityDocuments(facilityId, { page: filters.page, limit: 20, search: committedSearch || undefined,
    docType: filters.docType || undefined, expiryStatus: filters.expiryStatus || undefined }, active && !pendingSearch, navigationKey);
  const targetPage = list.data ? Math.max(1, Math.min(list.data.meta.page, list.data.meta.totalPages)) : filters.page;
  const correctingPage = !!list.data && targetPage !== filters.page;
  useEffect(() => {
    if (correctingPage) setFilters((current) => ({ ...current, page: targetPage }));
  }, [correctingPage, targetPage]);
  if (!active) return null;
  const data = correctingPage ? null : list.data;
  const busy = pendingSearch || correctingPage || list.status === 'loading';
  const filtered = !!(search.trim() || filters.docType || filters.expiryStatus);
  const clearSearch = () => { setSearch(''); setCommittedSearch(''); setComposing(false); setFilters((current) => ({ ...current, page: 1 })); };
  const clearFilters = () => { clearSearch(); setFilters({ docType: '', expiryStatus: '', page: 1 }); };
  const loadingLabel = pendingSearch ? 'Đang chờ tìm kiếm…' : list.refreshing ? 'Đang làm mới hồ sơ…' : 'Đang tải hồ sơ…';
  const error = list.error;
  function closeDetail() {
    setSelectedId(null);
    window.requestAnimationFrame(() => (trigger.current?.isConnected ? trigger.current : panel.current)?.focus({ preventScroll: true }));
  }
  return <section ref={panel} tabIndex={-1} className="facility-documents" aria-labelledby={id + '-title'}>
    <header className="documents-heading"><div><h2 id={id + '-title'}>Hồ sơ điện tử</h2>
      <p role="status" aria-live="polite">{busy ? loadingLabel : data
        ? `${documentNumberFormat.format(data.meta.total)} hồ sơ${filtered ? ' phù hợp bộ lọc' : ' của cơ sở'}` : 'Quản lý hồ sơ pháp lý và thời hạn hiệu lực.'}</p>
    </div><button type="button" className="documents-button" aria-label="Làm mới danh sách hồ sơ"
      aria-disabled={busy || list.status === 'idle' || error?.code === 'UNAUTHORIZED'}
      onClick={() => { if (!busy && list.status !== 'idle' && error?.code !== 'UNAUTHORIZED') list.refresh(); }}>
      <RefreshCw size={18} strokeWidth={1.75} aria-hidden="true" />Làm mới</button></header>
    <FacilityDocumentsFilters id={id} search={search} docType={filters.docType} expiryStatus={filters.expiryStatus}
      onSearch={(value) => { setSearch(value); setFilters((current) => ({ ...current, page: 1 })); }}
      onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)}
      onType={(docType) => setFilters((current) => ({ ...current, docType, page: 1 }))}
      onExpiry={(expiryStatus) => setFilters((current) => ({ ...current, expiryStatus, page: 1 }))}
      onClearSearch={clearSearch} onClear={clearFilters} />
    <div className="documents-results" aria-busy={busy}>
      {error && !busy && <div className={data ? 'documents-warning' : 'documents-state'} role="alert">
        <p>{data ? 'Chưa làm mới được hồ sơ. Đang hiển thị kết quả từ lần tải trước. ' : ''}{error.message}</p>
        {canRetryDocuments(error.code) && <button type="button" className="documents-button" onClick={list.retry}>Thử lại danh sách</button>}
      </div>}
      {data?.data.length ? <FacilityDocumentsList rows={data.data} onView={(documentId, button) => { trigger.current = button; setSelectedId(documentId); }} />
        : busy ? <div className="documents-state" aria-hidden="true">{loadingLabel}</div>
        : data && !error ? <div className="documents-state"><h3>{filtered ? 'Không tìm thấy hồ sơ phù hợp' : 'Cơ sở chưa có hồ sơ điện tử'}</h3>
          <p>{filtered ? 'Thử thay đổi từ khóa hoặc bộ lọc.' : 'Hồ sơ được bổ sung sẽ hiển thị tại đây.'}</p></div> : null}
    </div>
    <nav className="documents-pagination" aria-label="Phân trang hồ sơ" hidden={!busy && !data?.meta.totalPages}>
      <span>{data ? `Trang ${documentNumberFormat.format(data.meta.page)} / ${documentNumberFormat.format(data.meta.totalPages)}` : 'Đang tải phân trang…'}</span>
      <div><button type="button" className="documents-button" aria-disabled={busy || !data || data.meta.page <= 1}
        onClick={() => { if (!busy && data && data.meta.page > 1) setFilters((current) => ({ ...current, page: current.page - 1 })); }}><ChevronLeft size={16} aria-hidden="true" />Trước</button>
        <button type="button" className="documents-button" aria-disabled={busy || !data || data.meta.page >= data.meta.totalPages}
          onClick={() => { if (!busy && data && data.meta.page < data.meta.totalPages) setFilters((current) => ({ ...current, page: current.page + 1 })); }}>Sau<ChevronRight size={16} aria-hidden="true" /></button></div>
    </nav>
    {active && selectedId && <FacilityDocumentDetailDialog key={selectedId} facilityId={facilityId} documentId={selectedId} onClose={closeDetail} />}
  </section>;
}
