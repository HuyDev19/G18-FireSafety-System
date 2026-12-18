import { useEffect, useState } from 'react';
import { getFacilities } from '../../facilities/facilities.api';
import { button, field, LoadStatus } from './Controls';
import type { FacilityChoice } from './violations.types';
import { errorText } from './violations.api';

export function FacilityPicker({ selected, onChange }: {
  selected: FacilityChoice | null; onChange: (item: FacilityChoice | null) => void;
}) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [items, setItems] = useState<FacilityChoice[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const term = query.trim();
  useEffect(() => {
    if (selected || !term) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const timer = window.setTimeout(async () => {
      try {
        const result = await getFacilities({ search: term, page, limit: 10 }, controller.signal);
        if (!controller.signal.aborted) {
          setItems(result.data);
          setMore(page < result.meta.totalPages);
        }
      } catch (err) {
        if (!controller.signal.aborted) setError(errorText(err));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 300);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [selected, term, page, retry]);
  if (selected) return <div className="text-sm font-medium">Cơ sở
    <div className="mt-1 flex items-center justify-between gap-2 rounded-md border bg-blue-50 px-3 py-1">
      <span>{selected.code} · {selected.name}</span>
      <button type="button" className={button} onClick={() => { setQuery(''); setPage(1); onChange(null); }}>Bỏ chọn</button>
    </div>
  </div>;
  return <div className="relative">
    <label className="block text-sm font-medium">Tìm cơ sở
      <input className={field} type="search" value={query} placeholder="Tên hoặc mã cơ sở" onChange={event => {
        setQuery(event.target.value); setPage(1);
      }} />
    </label>
    {term && <div className="mt-1 rounded-md border bg-white p-2 text-sm">
      <LoadStatus loading={loading} error={error} retry={() => setRetry(n => n + 1)} />
      {!loading && !error && <>
        {items.length === 0 && <p role="status">Không tìm thấy cơ sở phù hợp.</p>}
        <ul>{items.map(item => <li key={item.id}><button type="button" onClick={() => onChange(item)}
          className="w-full rounded p-2 text-left hover:bg-blue-50">{item.code} · {item.name}</button></li>)}</ul>
        {(page > 1 || more) && <div className="flex gap-2">
          <button type="button" className={button} disabled={page === 1} onClick={() => setPage(page - 1)}>Trước</button>
          <button type="button" className={button} disabled={!more} onClick={() => setPage(page + 1)}>Sau</button>
        </div>}
      </>}
    </div>}
  </div>;
}
