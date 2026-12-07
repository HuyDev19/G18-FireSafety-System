import type { ScheduleChoice } from './scheduleLookups.api';
import type { useScheduleLookups } from './useScheduleLookups';

interface Props {
  kind: 'facility' | 'inspector'; lookup: ReturnType<typeof useScheduleLookups>;
  selected: ScheduleChoice | null; onSelect: (value: ScheduleChoice | null) => void; error?: string; busy: boolean;
}
export function ScheduleLookupField({ kind, lookup, selected, onSelect, error, busy }: Props) {
  const label = kind === 'facility' ? 'cơ sở' : 'cán bộ';
  const id = `create-${kind}`, totalPages = lookup.data?.meta.totalPages ?? 0;
  return <fieldset className="schedules-lookup" disabled={busy} aria-describedby={error ? `${id}-error` : undefined}>
    <legend>{kind === 'facility' ? 'Cơ sở' : 'Cán bộ kiểm tra'} <span aria-hidden="true">*</span><span className="schedules-visually-hidden"> (bắt buộc)</span></legend>
    <label htmlFor={`${id}-search`}>Tìm {kind === 'facility' ? 'theo mã hoặc tên cơ sở' : 'theo tên cán bộ'}</label>
    <input id={`${id}-search`} type="search" autoComplete="off" value={lookup.search} onChange={(event) => lookup.changeSearch(event.target.value)}
      aria-invalid={!!error || undefined} aria-describedby={error ? `${id}-error ${id}-help` : `${id}-help`} />
    {selected && <div className="schedules-lookup-selection"><p>Đã chọn: <strong>{selected.label}</strong><span>{selected.description}</span></p>
      <button type="button" className="schedules-button" aria-label={`Bỏ chọn ${label}`} onClick={() => onSelect(null)}>Bỏ chọn</button></div>}
    <div className="schedules-lookup-results" aria-busy={lookup.loading} aria-label={`Kết quả tìm ${label}`}>
      {lookup.loading ? <p role="status">Đang tìm {label}…</p>
        : lookup.error ? <div role="alert"><p>{lookup.error}</p><button type="button" className="schedules-button" onClick={lookup.retry}>Thử lại {label}</button></div>
        : lookup.data?.data.length ? <ul>{lookup.data.data.map((choice) => <li key={choice.id}>
          <button type="button" className="schedules-lookup-option" disabled={!choice.eligible} aria-pressed={choice.id === selected?.id} onClick={() => { if (choice.eligible) onSelect(choice); }}>
            <strong>{choice.label}</strong><span>{choice.description}</span>
          </button></li>)}</ul> : <p role="status">Không tìm thấy {label} trong kết quả tìm kiếm.</p>}
    </div>
    <nav className="schedules-lookup-pagination" aria-label={`Phân trang ${label}`}>
      <button type="button" className="schedules-button" aria-label={`Trang ${label} trước`} disabled={lookup.loading || lookup.page <= 1} onClick={() => lookup.changePage(lookup.page - 1)}>Trước</button>
      <span>Trang {totalPages ? lookup.page : 0}/{totalPages}</span>
      <button type="button" className="schedules-button" aria-label={`Trang ${label} sau`} disabled={lookup.loading || lookup.page >= totalPages} onClick={() => lookup.changePage(lookup.page + 1)}>Sau</button>
    </nav>
    <p id={`${id}-help`} className="schedules-lookup-help">{kind === 'facility' ? 'Tìm kiếm và phân trang từ máy chủ, trong phạm vi được cấp quyền.'
      : 'Chỉ chọn cán bộ đang hoạt động. Kết quả có thể gồm tài khoản đang khóa; hãy xem các trang khác. Không yêu cầu cùng địa bàn cơ sở.'}</p>
    {error && <p className="schedules-field-error" id={`${id}-error`}>{error}</p>}
  </fieldset>;
}
