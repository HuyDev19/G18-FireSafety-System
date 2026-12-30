import { groupCriteria } from './checklist';
import { splitTitle, type Draft, type Person } from './draft';
import type { Criterion } from './pc03.api';

export type MissingField = { id: string; label: string };

const vnDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' });

// Khớp startOfNextVnDay ở Backend (BUG-QA-09): hạn khắc phục sớm nhất là ngày mai theo giờ Việt Nam.
export function minRemediationDate(now = Date.now()): string {
  return vnDay.format(now + 86_400_000);
}

function missingPeople(people: Person[], group: 'attendee' | 'representative', label: string): MissingField[] {
  const filled = people.filter(({ name, title }) => name.trim() || title.trim());
  // Dòng bỏ trống hoàn toàn không được in, trừ khi cả nhóm chưa có ai.
  return (filled.length ? filled : people.slice(0, 1)).flatMap(person => {
    const id = `pc03-${group}-${person.id}`;
    const order = people.indexOf(person) + 1;
    const missing: MissingField[] = [];
    if (!person.name.trim()) missing.push({ id: id + '-name', label: `Họ tên ${label} ${order}` });
    if (!person.title.trim() && !splitTitle(person.name)[1]) missing.push({ id: id + '-title', label: `Chức vụ ${label} ${order}` });
    return missing;
  });
}

/** Các mục phải nhập trước khi nộp để phôi PC03 không còn dòng chấm (BUG-DRY-04b). */
export function findMissingFields(draft: Draft, criteria: Criterion[], now = Date.now()): MissingField[] {
  const text = (name: 'parentAgencyName' | 'inspectingAgencyName' | 'facilityStatement' | 'previousRemediation' | 'conclusion' | 'recommendation',
    label: string): MissingField[] => draft[name].trim() ? [] : [{ id: 'pc03-' + name, label }];
  const minDate = minRemediationDate(now);
  const unanswered = groupCriteria(criteria).flatMap(([, rows]) => rows).filter(({ id, isMandatory }) => isMandatory && !draft.items[id]?.result);
  const failed = criteria.some(({ id }) => draft.items[id]?.result === 'FAIL');

  return [
    ...text('parentAgencyName', 'Cơ quan cấp trên trực tiếp'),
    ...text('inspectingAgencyName', 'Cơ quan / đơn vị chủ trì kiểm tra'),
    ...missingPeople(draft.attendees, 'attendee', 'thành viên đoàn'),
    ...missingPeople(draft.representatives, 'representative', 'người đại diện cơ sở'),
    ...text('facilityStatement', 'Nội dung cơ sở trình bày về công tác PCCC'),
    ...text('previousRemediation', 'Kết quả khắc phục các lần kiểm tra trước'),
    ...(unanswered.length ? [{
      id: 'pc03-criterion-' + unanswered[0].id,
      label: `Checklist: còn ${unanswered.length} tiêu chí bắt buộc chưa đánh giá`,
    }] : []),
    ...text('conclusion', 'Kết luận kiểm tra'),
    ...text('recommendation', 'Kiến nghị và biện pháp xử lý'),
    ...(failed && draft.remediationDeadline < minDate ? [{
      id: 'pc03-remediationDeadline',
      label: `Hạn khắc phục (có tiêu chí Không đạt, chọn từ ngày ${minDate.split('-').reverse().join('/')} trở đi)`,
    }] : []),
  ];
}
