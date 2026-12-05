import { useId } from 'react';
import type { FacilitiesErrorCode, FacilityRiskHistory } from './facilities.types';
import type { FacilityRiskHistoryResource } from './useFacilityRiskHistory';

const eventLabels = new Map<string, string>([
  ['INSPECTION_APPROVED', 'Duyệt biên bản kiểm tra PC03'],
  ['VIOLATION_RESOLVED', 'Nghiệm thu khắc phục vi phạm'],
  ['MANUAL_OVERRIDE', 'Ghi đè điểm rủi ro thủ công'],
  ['FACILITY_RECALCULATED', 'Hệ thống tự động tính lại điểm'],
  ['EQUIPMENT_STATUS_CHANGED', 'Thay đổi trạng thái thiết bị PCCC'],
]);
const errors: Record<FacilitiesErrorCode, string> = {
  BAD_REQUEST: 'Mã định danh cơ sở không hợp lệ. Vui lòng mở lại cơ sở từ danh sách.',
  UNAUTHORIZED: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.',
  FORBIDDEN: 'Bạn không có quyền xem lịch sử biến động điểm rủi ro của cơ sở này.',
  NOT_FOUND: 'Không tìm thấy cơ sở hoặc cơ sở đã bị xóa. Chưa thể tải lịch sử biến động điểm rủi ro.',
  RATE_LIMITED: 'Có quá nhiều yêu cầu. Vui lòng chờ một lúc rồi thử lại.',
  SERVER_ERROR: 'Máy chủ chưa thể tải lịch sử biến động điểm rủi ro. Vui lòng thử lại sau.',
  NETWORK_ERROR: 'Không thể kết nối máy chủ để tải lịch sử. Vui lòng kiểm tra kết nối và thử lại.',
  TIMEOUT: 'Yêu cầu tải lịch sử đã hết thời gian chờ. Vui lòng thử lại.',
  MALFORMED_RESPONSE: 'Dữ liệu lịch sử biến động điểm rủi ro không hợp lệ. Vui lòng thử lại hoặc liên hệ quản trị viên.',
  API_ERROR: 'Chưa thể tải lịch sử biến động điểm rủi ro. Vui lòng thử lại.',
  UNKNOWN: 'Chưa thể tải lịch sử biến động điểm rủi ro. Vui lòng thử lại.',
  CANCELED: '',
};
const timeFormat = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  timeZone: 'Asia/Ho_Chi_Minh',
});
function Time({ value }: { value: string }) {
  return <time dateTime={value}>{timeFormat.format(new Date(value))}</time>;
}
function Delta({ before, after }: { before: number; after: number }) {
  const difference = after - before;
  const direction = difference > 0 ? 'increase' : difference < 0 ? 'decrease' : 'unchanged';
  const label = difference > 0 ? '+' + difference + ' — Tăng ' + difference + ' điểm'
    : difference < 0 ? '−' + Math.abs(difference) + ' — Giảm ' + Math.abs(difference) + ' điểm' : '0 — Không đổi';
  return <span className={'facilities-risk-history-delta facilities-risk-history-' + direction}>{label}</span>;
}
function HistoryRow({ entry }: { entry: FacilityRiskHistory }) {
  return <tr>
    <td className="facilities-risk-history-time"><Time value={entry.recordedAt} /></td>
    <td>{eventLabels.get(entry.triggerEvent) ?? entry.triggerEvent}</td>
    <td className="facilities-risk-history-score">{entry.scoreBefore}</td>
    <td className="facilities-risk-history-score">{entry.scoreAfter}</td>
    <td><Delta before={entry.scoreBefore} after={entry.scoreAfter} /></td>
    <td className="facilities-risk-history-reason">
      <p>{entry.changeReason?.trim() ? entry.changeReason : 'Chưa có lý do được ghi nhận.'}</p>
      {entry.inspectionId
        ? <p className="facilities-risk-history-reference">Mã liên kết PC03: <span>{entry.inspectionId}</span></p>
        : <p className="facilities-risk-history-reference">Không có liên kết biên bản.</p>}
      {entry.inspection?.result.trim() && <p className="facilities-risk-history-reference">Kết quả: {entry.inspection.result}</p>}
      {entry.inspection?.approvedAt && <p className="facilities-risk-history-reference">Duyệt lúc: <Time value={entry.inspection.approvedAt} /></p>}
    </td>
  </tr>;
}

export function FacilityRiskHistoryPanel({ history, onRetry }: {
  history: FacilityRiskHistoryResource; onRetry: () => void;
}) {
  const id = useId();
  const headingId = 'risk-history-heading-' + id;
  const hintId = 'risk-history-hint-' + id;
  const busy = history.status === 'loading';
  const canRetry = history.status === 'error'
    && !['BAD_REQUEST', 'UNAUTHORIZED', 'FORBIDDEN', 'NOT_FOUND'].includes(history.error.code);
  return <section className="facilities-risk-history" aria-labelledby={headingId}>
    <h3 id={headingId}>Lịch sử biến động điểm rủi ro</h3>
    {/* Keep announcements outside the busy container; do not make the entire table live. */}
    <p className="facilities-sr-only" role="status" aria-atomic="true">
      {busy ? 'Đang tải lịch sử biến động điểm rủi ro.'
        : history.status === 'success' && history.data.length ? 'Đã tải ' + history.data.length + ' bản ghi lịch sử.'
        : history.status === 'success' ? 'Chưa có lịch sử biến động điểm rủi ro.' : ''}
    </p>
    <div aria-busy={busy}>
      {busy && <div className="facilities-risk-history-skeleton" aria-hidden="true"><span /><span /><span /></div>}
      {history.status === 'error' && <div className="facilities-risk-history-state">
        <p role="alert">{errors[history.error.code]}</p>
        {canRetry && <button type="button" className="facilities-button" aria-label="Thử lại tải lịch sử biến động điểm rủi ro" onClick={onRetry}>Thử lại</button>}
      </div>}
      {history.status === 'canceled' && <div className="facilities-risk-history-state">
        <button type="button" className="facilities-button" onClick={onRetry}>Tải lại lịch sử</button>
      </div>}
      {history.status === 'success' && (history.data.length ? <>
        <p id={hintId} className="facilities-risk-history-hint">Theo thứ tự thời gian từ cũ đến mới · Giờ Việt Nam. Cuộn ngang để xem đầy đủ nếu cần.</p>
        <div className="facilities-table-scroll facilities-risk-history-scroll" role="region" tabIndex={0}
          aria-labelledby={headingId} aria-describedby={hintId}>
          <table className="facilities-risk-history-table">
            <caption className="facilities-sr-only">Các lần biến động điểm rủi ro, lý do và mã liên kết biên bản PC03</caption>
            <thead><tr>{['Thời điểm', 'Sự kiện', 'Điểm trước', 'Điểm sau', 'Biến động', 'Lý do và căn cứ'].map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
            <tbody>{history.data.map((entry) => <HistoryRow key={entry.id} entry={entry} />)}</tbody>
          </table>
        </div>
      </> : <p className="facilities-risk-history-empty">Chưa có lịch sử biến động điểm rủi ro.</p>)}
    </div>
  </section>;
}
