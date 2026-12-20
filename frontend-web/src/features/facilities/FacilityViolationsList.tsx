import type { FacilityViolation } from './facilityViolations.types';
import { formatViolationDate } from './facilityViolations.presentation';
import { ViolationSeverityBadge, ViolationStatusBadge } from './FacilityViolationBadges';

export function FacilityViolationsList({ rows, onSelect }: {
  rows: FacilityViolation[]; onSelect: (id: string) => void;
}) {
  return <div className="violation-table-wrap"><table className="violation-table">
    <caption className="facilities-sr-only">Danh sách vi phạm PCCC của cơ sở</caption>
    <thead><tr><th scope="col">Nội dung vi phạm</th><th scope="col">Mức độ</th>
      <th scope="col">Hạn khắc phục</th><th scope="col">Trạng thái</th><th scope="col">Thao tác</th></tr></thead>
    <tbody>{rows.map((row, index) => <tr key={row.id}>
      <th scope="row" className="violation-description">{row.description}</th>
      <td data-label="Mức độ"><ViolationSeverityBadge severity={row.severity} /></td>
      <td data-label="Hạn khắc phục"><time dateTime={row.deadline}>{formatViolationDate(row.deadline)}</time></td>
      <td data-label="Trạng thái"><ViolationStatusBadge status={row.status} /></td>
      <td className="violation-action"><button type="button" className="violation-link" onClick={() => onSelect(row.id)}
        aria-label={'Xem chi tiết vi phạm ' + (index + 1) + ': ' + row.description}>Xem chi tiết</button></td>
    </tr>)}</tbody>
  </table></div>;
}
