import type { ReactNode } from 'react';
import { DETAIL_CARD, FIELD_EXAMPLES, FIELD_INPUT, FIELD_LABEL, type Field } from './constants';
import type { Draft } from './draft';
import { InputExample, PersonFields } from './FormFields';
import { minRemediationDate } from './submitChecks';

export function ReportFields({ draft, change, invalid, children }: {
  draft: Draft; change: (value: Partial<Draft>) => void; invalid: ReadonlySet<string>; children: ReactNode;
}) {
  const setField = (field: Field, value: string) => change({ [field]: value });
  function field(name: Field, label: string, type = 'text') {
    const inputId = `pc03-${name}`;
    const exampleId = `${inputId}-example`;

    return (
      <div className="min-w-0">
        <label htmlFor={inputId} className={FIELD_LABEL}>{label}</label>
        <input
          id={inputId}
          className={FIELD_INPUT}
          type={type}
          min={name === 'remediationDeadline' ? minRemediationDate() : type === 'number' ? 1 : undefined}
          readOnly={['facilityName', 'facilityAddress', 'facilityManagerName', 'startedAt'].includes(name)}
          value={draft[name]}
          aria-invalid={invalid.has(inputId) || undefined}
          aria-describedby={exampleId}
          onChange={(event) => setField(name, event.target.value)}
        />
        <InputExample id={exampleId}>{FIELD_EXAMPLES[name]}</InputExample>
      </div>
    );
  }

  function notes(name: Field, label: string) {
    const inputId = `pc03-${name}`;
    const exampleId = `${inputId}-example`;

    return (
      <div className="min-w-0">
        <label htmlFor={inputId} className={FIELD_LABEL}>{label}</label>
        <textarea
          id={inputId}
          className={FIELD_INPUT}
          rows={5}
          value={draft[name]}
          aria-invalid={invalid.has(inputId) || undefined}
          aria-describedby={exampleId}
          onChange={(event) => setField(name, event.target.value)}
        />
        <InputExample id={exampleId}>{FIELD_EXAMPLES[name]}</InputExample>
      </div>
    );
  }


  return <>
      <section className={DETAIL_CARD}>
        <h2 className="font-semibold">Thành phần đoàn kiểm tra PC03</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {field('parentAgencyName', 'Cơ quan cấp trên trực tiếp')}
          {field('inspectingAgencyName', 'Cơ quan / đơn vị chủ trì kiểm tra')}
        </div>
        <PersonFields
          people={draft.attendees}
          label="thành viên đoàn"
          invalid={invalid}
          onChange={(attendees) => change({ attendees })}
        />
      </section>

      <section className={DETAIL_CARD}>
        <h2 className="font-semibold">Đại diện cơ sở</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {field('facilityName', 'Tên cơ sở')}
          {field('facilityAddress', 'Địa chỉ cơ sở')}
          {field('facilityManagerName', 'Đại diện (tổ chức quản lý cơ sở)')}
        </div>
        <PersonFields
          people={draft.representatives}
          label="người đại diện cơ sở"
          invalid={invalid}
          onChange={(representatives) => change({ representatives })}
        />
        {notes('facilityStatement', 'Nội dung cơ sở trình bày về công tác PCCC')}
        {notes('previousRemediation', 'Kết quả khắc phục các lần kiểm tra trước')}
      </section>
      {children}
      <section className={DETAIL_CARD}>
        <h2 className="font-semibold">Hoàn tất biên bản</h2>
        {notes('conclusion', 'Kết luận kiểm tra')}
        {notes('recommendation', 'Kiến nghị và biện pháp xử lý')}
        <div className="grid gap-4 sm:grid-cols-2">
          {field('startedAt', 'Thời điểm bắt đầu kiểm tra', 'datetime-local')}
          {field('finishedAt', 'Thời điểm lập xong biên bản', 'datetime-local')}
          {field('remediationDeadline', 'Hạn khắc phục', 'date')}
        </div>
      </section>
  </>;
}
