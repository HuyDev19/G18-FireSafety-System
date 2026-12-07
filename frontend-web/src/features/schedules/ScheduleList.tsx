import { ScheduleActions } from './ScheduleActions';
import { Link } from 'react-router-dom';
import { formatScheduleDate } from './scheduleDates';
import { inspectionTypeLabels, scheduleStatusLabels } from './schedules.presentation';
import type { Schedule } from './schedules.types';

export function ScheduleList({ schedules }: { schedules: Schedule[] }) {
  return (
    <div className="schedules-table-scroll" role="region" aria-label="Bảng lịch kiểm tra, có thể cuộn ngang" tabIndex={0}>
      <table className="schedules-table">
        <caption className="schedules-visually-hidden">Danh sách lịch kiểm tra trong phạm vi được cấp quyền</caption>
        <colgroup><col className="schedules-col-facility" /><col className="schedules-col-inspector" /><col className="schedules-col-date" /><col className="schedules-col-type" /><col className="schedules-col-status" /><col className="schedules-col-actions" /></colgroup>
        <thead><tr><th scope="col">Cơ sở</th><th scope="col">Cán bộ phụ trách</th><th scope="col">Ngày dự kiến</th><th scope="col">Loại kiểm tra</th><th scope="col">Trạng thái</th><th scope="col">Thao tác</th></tr></thead>
        <tbody>
          {schedules.map((schedule) => (
            <tr key={schedule.id}>
              <th scope="row">
                <span className="schedules-code">{schedule.facility.code}</span>
                <Link className="schedules-facility-link" to={`/facilities/${encodeURIComponent(schedule.facilityId)}`}>{schedule.facility.name}</Link>
                {schedule.facility.district && <span className="schedules-district">{schedule.facility.district}</span>}
                {schedule.rescheduleNote?.trim() && <p className="schedules-note"><span>Lý do dời / hủy: </span>{schedule.rescheduleNote}</p>}
              </th>
              <td className="schedules-inspector">{schedule.inspector.fullName}</td>
              <td className="schedules-date"><time dateTime={schedule.plannedDate}>{formatScheduleDate(schedule.plannedDate)}</time></td>
              <td>{inspectionTypeLabels[schedule.inspectionType]}</td>
              <td><span className={`schedules-badge schedules-status-${schedule.status.toLowerCase()}`}><span aria-hidden="true" />{scheduleStatusLabels[schedule.status]}</span></td>
              <td><ScheduleActions schedule={schedule} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
