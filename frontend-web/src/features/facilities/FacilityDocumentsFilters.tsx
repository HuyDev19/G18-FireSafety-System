import { Search, X } from 'lucide-react';
import { useRef, type CompositionEventHandler } from 'react';
import { Role2Select } from '../equipments/Role2Select';
import { documentTypes, documentExpiryStatuses, type DocumentType, type DocumentExpiryStatus } from './documents.types';
import { documentTypeLabels, documentExpiryLabels } from './documents.presentation';

const typeOptions = [{ value: '', label: 'Tất cả loại hồ sơ' }, ...documentTypes.map((value) => ({ value, label: documentTypeLabels[value] }))];
const expiryOptions = [{ value: '', label: 'Tất cả trạng thái' }, ...documentExpiryStatuses.map((value) => ({ value, label: documentExpiryLabels[value] }))];
export function FacilityDocumentsFilters({ id, search, docType, expiryStatus, onSearch, onType, onExpiry,
  onClear, onClearSearch, onCompositionStart, onCompositionEnd }: {
  id: string; search: string; docType: DocumentType | ''; expiryStatus: DocumentExpiryStatus | '';
  onSearch: (value: string) => void; onType: (value: DocumentType | '') => void;
  onExpiry: (value: DocumentExpiryStatus | '') => void; onClear: () => void; onClearSearch: () => void;
  onCompositionStart: CompositionEventHandler<HTMLInputElement>; onCompositionEnd: CompositionEventHandler<HTMLInputElement>;
}) {
  const searchRef = useRef<HTMLInputElement>(null);
  return <div className="documents-filters">
    <div className="documents-field documents-search-field"><label htmlFor={id + '-search'}>Tìm hồ sơ</label>
      <div className="documents-search-control"><Search size={18} strokeWidth={1.75} aria-hidden="true" />
        <input ref={searchRef} id={id + '-search'} type="search" value={search} maxLength={120} placeholder="Tiêu đề, số văn bản, cơ quan cấp"
          onChange={(event) => onSearch(event.target.value)} onCompositionStart={onCompositionStart} onCompositionEnd={onCompositionEnd} />
        {!!search && <button type="button" onClick={() => { onClearSearch(); searchRef.current?.focus(); }} aria-label="Xóa từ khóa tìm hồ sơ" title="Xóa từ khóa">
          <X size={18} strokeWidth={1.75} aria-hidden="true" /></button>}
      </div>
    </div>
    <div className="documents-field"><label htmlFor={id + '-type'}>Loại hồ sơ</label>
      <Role2Select id={id + '-type'} label="Loại hồ sơ" value={docType} options={typeOptions}
        onChange={(value) => { if (value === '' || documentTypes.some((item) => item === value)) onType(value as DocumentType | ''); }} />
    </div>
    <div className="documents-field"><label htmlFor={id + '-expiry'}>Hiệu lực</label>
      <Role2Select id={id + '-expiry'} label="Hiệu lực hồ sơ" value={expiryStatus} options={expiryOptions}
        onChange={(value) => { if (value === '' || documentExpiryStatuses.some((item) => item === value)) onExpiry(value as DocumentExpiryStatus | ''); }} />
    </div>
    {!!(search || docType || expiryStatus) && <button type="button" className="documents-button documents-clear" onClick={() => { onClear(); searchRef.current?.focus(); }}>Xóa bộ lọc</button>}
  </div>;
}
