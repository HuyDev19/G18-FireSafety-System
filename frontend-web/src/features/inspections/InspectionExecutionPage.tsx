import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';

type Result = 'PASS' | 'FAIL' | 'NA';

const RESULTS: { value: Result; label: string; selected: string }[] = [
  { value: 'PASS', label: 'Đạt', selected: 'border-green-700 bg-green-700 text-white' },
  { value: 'FAIL', label: 'Không đạt', selected: 'border-red-700 bg-red-700 text-white' },
  { value: 'NA', label: 'KAD', selected: 'border-slate-700 bg-slate-700 text-white' },
];

const GROUPS = [
  {
    title: 'Lối thoát nạn',
    criteria: [
      { code: 'TC-01', mandatory: true, text: 'Lối đi, hành lang, cầu thang thoát nạn thông thoáng, không có vật cản trở.' },
      { code: 'TC-02', mandatory: true, text: 'Cửa thoát nạn mở theo chiều thoát, không khóa trái, tay nắm panic bar hoạt động tốt.' },
      { code: 'TC-03', mandatory: true, text: 'Đèn chiếu sáng sự cố và đèn Exit chỉ dẫn thoát nạn hoạt động bình thường khi mất điện lưới.' },
    ],
  },
  {
    title: 'Phòng cháy chữa cháy',
    criteria: [
      { code: 'TC-04', mandatory: true, text: 'Tủ trung tâm báo cháy hoạt động bình thường, không hiển thị lỗi mất nguồn/mất zone.' },
      { code: 'TC-05', mandatory: false, text: 'Đầu báo khói/nhiệt không bị bám bụi bẩn, không bị che khuất trong bán kính 0.5m.' },
      { code: 'TC-06', mandatory: true, text: 'Nút ấn báo cháy khẩn cấp và chuông/còi báo động hoạt động tốt khi kích hoạt thử nghiệm.' },
      { code: 'TC-07', mandatory: true, text: 'Bình chữa cháy xách tay đủ số lượng, bố trí đúng vị trí, áp suất kim đồng hồ ở vạch xanh.' },
      { code: 'TC-08', mandatory: true, text: 'Hạn kiểm định và bảo dưỡng bình chữa cháy còn hiệu lực (< 12 tháng từ lần nạp sạc gần nhất).' },
      { code: 'TC-09', mandatory: true, text: 'Máy bơm chữa cháy chính và máy bơm dự phòng khởi động tự động bình thường khi tụt áp.' },
      { code: 'TC-10', mandatory: true, text: 'Họng nước vách tường có đủ cuộn vòi, lăng phun, áp lực nước tại lăng đạt chuẩn (>= 2.5 bar).' },
    ],
  },
  {
    title: 'An toàn điện',
    criteria: [
      { code: 'TC-11', mandatory: true, text: 'Hệ thống dây dẫn điện bọc ống chống cháy, không câu móc tùy tiện hoặc để trần tiếp xúc vật liệu dễ cháy.' },
      { code: 'TC-12', mandatory: true, text: 'Tủ điện có trang bị Aptomat chống giật, chống quá tải phù hợp công suất tiêu thụ thực tế.' },
      { code: 'TC-13', mandatory: false, text: 'Bố trí biển cảnh báo nguy hiểm điện và ngắt nguồn điện khu vực không sử dụng ngoài giờ làm việc.' },
    ],
  },
  {
    title: 'Trách nhiệm và hồ sơ PCCC',
    criteria: [
      { code: 'TC-14', mandatory: true, text: 'Có Giấy chứng nhận thẩm duyệt thiết kế và Văn bản chấp thuận nghiệm thu PCCC theo quy định.' },
      { code: 'TC-15', mandatory: true, text: 'Phương án chữa cháy và cứu nạn cứu hộ (CNCH) của cơ sở được cấp có thẩm quyền phê duyệt.' },
      { code: 'TC-16', mandatory: true, text: 'Đội PCCC cơ sở được huấn luyện nghiệp vụ, có chứng nhận huấn luyện PCCC & CNCH còn hiệu lực.' },
    ],
  },
] as const;

const CRITERIA = GROUPS.flatMap(({ criteria }) => [...criteria]);
type CriterionCode = (typeof CRITERIA)[number]['code'];

const CHECKLIST_NOTE_EXAMPLES: Record<CriterionCode, string> = {
  'TC-01': 'Thùng hàng chắn một phần hành lang thoát nạn tầng 1.',
  'TC-02': 'Cửa thoát nạn phía sau bị khóa tại thời điểm kiểm tra.',
  'TC-03': 'Đèn Exit tại cầu thang tầng 2 không sáng khi thử mất điện.',
  'TC-04': 'Tủ báo cháy hiển thị lỗi tại khu vực kho thành phẩm.',
  'TC-05': 'Đầu báo khói số 03 bị hàng hóa xếp cao che khuất.',
  'TC-06': 'Còi báo động tại khu đóng gói không phát âm khi thử nút ấn.',
  'TC-07': 'Một bình chữa cháy ở cửa kho có kim áp suất ngoài vùng xanh.',
  'TC-08': 'Hai bình chữa cháy tại xưởng có tem bảo dưỡng đã hết hạn.',
  'TC-09': 'Bơm dự phòng không tự khởi động trong lần thử.',
  'TC-10': 'Họng nước vách tường tầng 1 thiếu lăng phun.',
  'TC-11': 'Dây điện tại khu đóng gói chưa được luồn ống bảo vệ.',
  'TC-12': 'Tủ điện khu kho thiếu thiết bị bảo vệ chống giật.',
  'TC-13': 'Tủ điện cạnh cửa kho chưa có biển cảnh báo.',
  'TC-14': 'Đại diện cơ sở chưa xuất trình văn bản chấp thuận nghiệm thu.',
  'TC-15': 'Đại diện cơ sở đã xuất trình phương án chữa cháy và CNCH.',
  'TC-16': 'Đã đối chiếu hồ sơ huấn luyện của đội PCCC cơ sở.',
};

const EMPTY_FIELDS = {
  parentAgencyName: '',
  inspectingAgencyName: '',
  facilityName: '',
  facilityAddress: '',
  facilityStatement: '',
  previousRemediation: '',
  recommendation: '',
  remediationDeadline: '',
  startedAt: '',
  finishedAt: '',
  pageCount: '',
  copyCount: '',
};

type Field = keyof typeof EMPTY_FIELDS;

const FIELD_EXAMPLES: Record<Field, string> = {
  parentAgencyName: 'Công an Thành phố Hồ Chí Minh',
  inspectingAgencyName: 'Phòng Cảnh sát PCCC và CNCH',
  facilityName: 'Công ty Cổ phần Sản xuất Nhựa Duy Tân',
  facilityAddress: '298 Hồ Học Lãm, phường An Lạc, Thành phố Hồ Chí Minh',
  facilityStatement: 'Đại diện cơ sở trình bày đã tổ chức diễn tập PCCC cho nhân viên.',
  previousRemediation: 'Cơ sở đã di dời hàng hóa khỏi hành lang thoát nạn theo kiến nghị lần trước.',
  recommendation: 'Nạp sạc các bình chữa cháy đã hết hạn và gửi ảnh minh chứng sau khi hoàn thành.',
  remediationDeadline: '26/11/2026',
  startedAt: '08:30 ngày 19/11/2026',
  finishedAt: '11:30 ngày 19/11/2026',
  pageCount: '2',
  copyCount: '3',
};

const PERSON_EXAMPLES = {
  'thành viên đoàn': [
    { name: 'Nguyễn Văn A', title: 'Đội trưởng – Trưởng đoàn kiểm tra' },
    { name: 'Trần Thị B', title: 'Cán bộ Đội Công tác PCCC' },
  ],
  'người đại diện cơ sở': [
    { name: 'Lê Văn C', title: 'Tổng Giám đốc' },
    { name: 'Phạm Thị D', title: 'Trưởng phòng Hành chính – An toàn' },
  ],
};

type Person = { id: string; name: string; title: string };
type Item = { result: Result | null; note: string };

type Draft = typeof EMPTY_FIELDS & {
  version: 1;
  updatedAt: string;
  attendees: Person[];
  representatives: Person[];
  items: Record<string, Item>;
};

const INPUT = 'mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm';
const CARD = 'rounded-lg border border-slate-200 bg-white p-4';
const BUTTON = 'rounded-md border border-slate-300 px-3 py-2 text-sm font-medium';

function InputExample({ id, children }: { id: string; children: string }) {
  return (
    <span id={id} className="mt-1 block text-xs font-normal text-slate-600">
      Ví dụ: {children}
    </span>
  );
}

function emptyPerson(): Person {
  return {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
    name: '',
    title: '',
  };
}

function emptyDraft(): Draft {
  return {
    ...EMPTY_FIELDS,
    version: 1,
    updatedAt: '',
    attendees: [emptyPerson()],
    representatives: [emptyPerson()],
    items: Object.fromEntries(CRITERIA.map(({ code }) => [code, { result: null, note: '' }])),
  };
}

function record(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function loadPeople(value: unknown): Person[] {
  const rows = Array.isArray(value)
    ? value.map((entry) => {
        const person = record(entry);
        return {
          id: text(person.id) || emptyPerson().id,
          name: text(person.name),
          title: text(person.title),
        };
      })
    : [];

  return rows.length ? rows : [emptyPerson()];
}

function loadDraft(key: string): Draft {
  const draft = emptyDraft();

  try {
    const raw = localStorage.getItem(key);
    if (!raw) return draft;

    const saved = record(JSON.parse(raw));
    if (saved.version !== 1) return draft;

    for (const field of Object.keys(EMPTY_FIELDS) as Field[]) {
      draft[field] = text(saved[field]);
    }

    draft.updatedAt = text(saved.updatedAt);
    draft.attendees = loadPeople(saved.attendees);
    draft.representatives = Array.isArray(saved.representatives)
      ? loadPeople(saved.representatives)
      : [{
          ...emptyPerson(),
          name: text(saved.representativeName),
          title: text(saved.representativeTitle),
        }];

    // Gộp cơ quan của các thành viên từ bản nháp cũ vào ô cơ quan chủ trì.
    if (typeof saved.inspectingAgencyName !== 'string' && Array.isArray(saved.attendees)) {
      const agencies = saved.attendees
        .map((person) => text(record(person).agency).trim())
        .filter(Boolean);
      draft.inspectingAgencyName = [...new Set(agencies)].join(' – ');
    }

    const items = record(saved.items);
    for (const { code } of CRITERIA) {
      const item = record(items[code]);
      draft.items[code] = {
        result: RESULTS.find(({ value }) => value === item.result)?.value ?? null,
        note: text(item.note),
      };
    }
  } catch {
    return emptyDraft();
  }

  return draft;
}

function PersonFields({
  people,
  label,
  onChange,
}: {
  people: Person[];
  label: keyof typeof PERSON_EXAMPLES;
  onChange: (people: Person[]) => void;
}) {
  function update(id: string, field: 'name' | 'title', value: string) {
    onChange(people.map((person) => person.id === id ? { ...person, [field]: value } : person));
  }

  const examples = PERSON_EXAMPLES[label];
  const group = label === 'thành viên đoàn' ? 'attendee' : 'representative';

  return (
    <div className="space-y-3">
      {people.map((person, index) => {
        const example = examples[index % examples.length];
        const nameId = `pc03-${group}-${person.id}-name`;
        const titleId = `pc03-${group}-${person.id}-title`;

        return (
          <div key={person.id} className="rounded-md border border-slate-200 p-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor={nameId} className="text-sm">
                  Họ tên {label} {index + 1}
                </label>
                <input
                  id={nameId}
                  className={INPUT}
                  value={person.name}
                  aria-describedby={`${nameId}-example`}
                  onChange={(event) => update(person.id, 'name', event.target.value)}
                />
                <InputExample id={`${nameId}-example`}>{example.name}</InputExample>
              </div>

              <div>
                <label htmlFor={titleId} className="text-sm">
                  Chức vụ {label} {index + 1}
                </label>
                <input
                  id={titleId}
                  className={INPUT}
                  value={person.title}
                  aria-describedby={`${titleId}-example`}
                  onChange={(event) => update(person.id, 'title', event.target.value)}
                />
                <InputExample id={`${titleId}-example`}>{example.title}</InputExample>
              </div>
            </div>

            {people.length > 1 && (
              <button
                type="button"
                className="mt-2 text-sm text-red-700 underline"
                onClick={() => onChange(people.filter(({ id }) => id !== person.id))}
              >
                Xóa {label} {index + 1}
              </button>
            )}
          </div>
        );
      })}

      <button
        type="button"
        className={BUTTON}
        onClick={() => onChange([...people, emptyPerson()])}
      >
        + Thêm {label}
      </button>
    </div>
  );
}

export function InspectionExecutionPage() {
  const { scheduleId } = useParams<{ scheduleId: string }>();

  if (!scheduleId) {
    return <p className="p-4">Không xác định được mã lịch kiểm tra.</p>;
  }

  return <InspectionForm key={scheduleId} scheduleId={scheduleId} />;
}

function InspectionForm({ scheduleId }: { scheduleId: string }) {
  const storageKey = `pccc:inspection-draft:${scheduleId}`;
  const [draft, setDraft] = useState(() => loadDraft(storageKey));
  const [saveError, setSaveError] = useState(false);

  useEffect(() => {
    if (!draft.updatedAt) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(draft));
      setSaveError(false);
    } catch {
      setSaveError(true);
    }
  }, [draft, storageKey]);

  function update(change: (current: Draft) => Partial<Draft>) {
    setDraft((current) => ({
      ...current,
      ...change(current),
      updatedAt: new Date().toISOString(),
    }));
  }

  function setField(field: Field, value: string) {
    update(() => ({ [field]: value }));
  }

  function setItem(code: CriterionCode, change: (item: Item) => Item) {
    update((current) => ({
      items: { ...current.items, [code]: change(current.items[code]) },
    }));
  }

  function clearDraft() {
    if (!window.confirm('Xóa toàn bộ bản nháp của lịch kiểm tra này?')) return;
    try {
      localStorage.removeItem(storageKey);
      setDraft(emptyDraft());
      setSaveError(false);
    } catch {
      setSaveError(true);
    }
  }

  function field(name: Field, label: string, type = 'text') {
    const inputId = `pc03-${name}`;
    const exampleId = `${inputId}-example`;

    return (
      <div>
        <label htmlFor={inputId} className="block text-sm">{label}</label>
        <input
          id={inputId}
          className={INPUT}
          type={type}
          min={type === 'number' ? 1 : undefined}
          value={draft[name]}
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
      <div>
        <label htmlFor={inputId} className="block text-sm">{label}</label>
        <textarea
          id={inputId}
          className={INPUT}
          rows={3}
          value={draft[name]}
          aria-describedby={exampleId}
          onChange={(event) => setField(name, event.target.value)}
        />
        <InputExample id={exampleId}>{FIELD_EXAMPLES[name]}</InputExample>
      </div>
    );
  }

  const answered = CRITERIA.filter(({ code }) => draft.items[code].result !== null).length;

  return (
    <>
      <main className="pc03-screen mx-auto max-w-3xl space-y-4 px-4 py-6 text-slate-900">
        <header>
          <h1 className="text-xl font-semibold">Biên bản kiểm tra an toàn PCCC (Mẫu PC03)</h1>
          <p className="text-sm text-slate-600">Lịch kiểm tra: {scheduleId}</p>
          <button
            type="button"
            className="mt-3 rounded-md bg-blue-700 px-4 py-2 font-medium text-white"
            onClick={() => window.print()}
          >
            Xuất biên bản PC03 (A4)
          </button>
          <p className={`mt-2 text-sm ${saveError ? 'text-red-700' : 'text-slate-600'}`} aria-live="polite">
            {saveError
              ? 'Thao tác với bản nháp thất bại. Vui lòng kiểm tra bộ nhớ trình duyệt.'
              : draft.updatedAt ? 'Đã lưu nháp trên thiết bị này.' : 'Chưa có thay đổi nào.'}
          </p>
        </header>

        <section className={`${CARD} space-y-3`}>
          <h2 className="font-semibold">Thành phần đoàn kiểm tra PC03</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {field('parentAgencyName', 'Cơ quan cấp trên trực tiếp')}
            {field('inspectingAgencyName', 'Cơ quan / đơn vị chủ trì kiểm tra')}
          </div>
          <PersonFields
            people={draft.attendees}
            label="thành viên đoàn"
            onChange={(attendees) => update(() => ({ attendees }))}
          />
        </section>

        <section className={`${CARD} space-y-3`}>
          <h2 className="font-semibold">Đại diện cơ sở</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {field('facilityName', 'Tên cơ sở')}
            {field('facilityAddress', 'Địa chỉ cơ sở')}
          </div>
          <PersonFields
            people={draft.representatives}
            label="người đại diện cơ sở"
            onChange={(representatives) => update(() => ({ representatives }))}
          />
          {notes('facilityStatement', 'Nội dung cơ sở trình bày về công tác PCCC')}
        </section>

        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold">Checklist {CRITERIA.length} tiêu chí</h2>
          <span className="text-sm text-slate-600">{answered}/{CRITERIA.length} đã đánh giá</span>
        </div>

        {GROUPS.map(({ title, criteria }) => (
          <section key={title} className={`${CARD} space-y-4`}>
            <h3 className="font-semibold">{title}</h3>
            {criteria.map(({ code, text: description, mandatory }) => {
              const item = draft.items[code];
              const exampleId = `pc03-note-example-${code}`;

              return (
                <fieldset key={code} className="border-t border-slate-200 pt-2">
                  <legend className="text-sm font-medium">
                    {code} · {description}{mandatory && ' (bắt buộc)'}
                  </legend>

                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {RESULTS.map(({ value, label, selected }) => (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={item.result === value}
                        className={`${BUTTON} ${item.result === value ? selected : 'bg-white'}`}
                        onClick={() => setItem(code, (current) => ({
                          ...current,
                          result: current.result === value ? null : value,
                        }))}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <textarea
                    className={INPUT}
                    rows={2}
                    aria-label={`Ghi chú cho tiêu chí ${code}`}
                    aria-describedby={exampleId}
                    placeholder={item.result === 'FAIL' ? 'Ghi rõ vị trí và lỗi phát hiện' : 'Ghi chú (nếu có)'}
                    value={item.note}
                    onChange={(event) => {
                      const note = event.target.value;
                      setItem(code, (current) => ({ ...current, note }));
                    }}
                  />
                  <InputExample id={exampleId}>{CHECKLIST_NOTE_EXAMPLES[code]}</InputExample>
                </fieldset>
              );
            })}
          </section>
        ))}

        <section className={`${CARD} space-y-3`}>
          <h2 className="font-semibold">Hoàn tất biên bản</h2>
          {notes('previousRemediation', 'Kết quả khắc phục kiến nghị lần trước (nếu có)')}
          {notes('recommendation', 'Kiến nghị và biện pháp xử lý')}
          <div className="grid gap-3 sm:grid-cols-2">
            {field('startedAt', 'Thời điểm bắt đầu kiểm tra', 'datetime-local')}
            {field('finishedAt', 'Thời điểm lập xong biên bản', 'datetime-local')}
            {field('remediationDeadline', 'Hạn khắc phục', 'date')}
            {field('pageCount', 'Số trang', 'number')}
            {field('copyCount', 'Số bản', 'number')}
          </div>
        </section>

        <button type="button" className={`${BUTTON} text-red-700`} onClick={clearDraft}>
          Xóa bản nháp
        </button>
      </main>

      <Pc03PrintReport draft={draft} />
    </>
  );
}

const BLANK = '……………………';

function filled(value: string): string {
  return value.trim() || BLANK;
}

function printDateTime(value: string): string {
  const parts = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!parts) return '… giờ … phút ngày … tháng … năm …………';
  const [, year, month, day, hour, minute] = parts;
  return `${hour} giờ ${minute} phút ngày ${day} tháng ${month} năm ${year}`;
}

function PrintPeople({ people }: { people: Person[] }) {
  const rows = people.filter(({ name, title }) => name.trim() || title.trim());

  return (
    <>
      {(rows.length ? rows : people.slice(0, 1)).map(({ id, name, title }) => (
        <p key={id}>– Ông/bà: {filled(name)}; chức vụ: {filled(title)}.</p>
      ))}
    </>
  );
}

function Pc03PrintReport({ draft }: { draft: Draft }) {
  return (
    <article className="pc03-print">
      <style>{`
        @media screen {
          .pc03-print { display: none; }
        }
        @media print {
          @page { size: A4 portrait; margin: 20mm 20mm 20mm 25mm; }
          .pc03-screen { display: none !important; }
          .pc03-print {
            color: #000;
            font: 13pt/1.35 "Times New Roman", serif;
            overflow-wrap: anywhere;
          }
          .pc03-print p { margin: 0 0 2mm; orphans: 2; widows: 2; }
          .pc03-print h1, .pc03-print h2 {
            margin: 0;
            text-align: center;
            font-weight: bold;
          }
          .pc03-print h1 { font-size: 16pt; }
          .pc03-print h2 { font-size: 14pt; }
          .pc03-print h3, .pc03-print h4 {
            margin: 4mm 0 2mm;
            font-weight: bold;
            break-after: avoid;
          }
          .pc03-print hr {
            width: 32mm;
            margin: 3mm auto 6mm;
            border-top: 1px solid #000;
          }
          .pc03-print ul { margin: 0 0 2mm; padding-left: 6mm; list-style: disc; }
          .pc03-print li { margin-bottom: 2mm; }
          .pc03-text { white-space: pre-wrap; }
          .pc03-letterhead, .pc03-signatures {
            display: grid;
            gap: 4mm;
            text-align: center;
            break-inside: avoid;
          }
          .pc03-letterhead { grid-template-columns: 2fr 3fr; font-size: 11pt; }
          .pc03-signatures {
            grid-template-columns: repeat(3, 1fr);
            margin-top: 6mm;
            min-height: 34mm;
            font-size: 11pt;
          }
        }
      `}</style>

      <div className="pc03-letterhead">
        <div>
          <div>{filled(draft.parentAgencyName)}</div>
          <strong>{filled(draft.inspectingAgencyName)}</strong>
          <hr />
        </div>
        <div>
          <strong>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</strong>
          <div><strong>Độc lập - Tự do - Hạnh phúc</strong></div>
          <hr />
        </div>
      </div>

      <h1>BIÊN BẢN KIỂM TRA</h1>
      <h2>Về phòng cháy, chữa cháy</h2>
      <hr />

      <p>Hồi {printDateTime(draft.startedAt)}, tại {filled(draft.facilityName)}.</p>
      <p>Địa chỉ: {filled(draft.facilityAddress)}</p>
      <p>Chúng tôi gồm:</p>
      <p>Đại diện: {filled(draft.inspectingAgencyName)}</p>
      <PrintPeople people={draft.attendees} />

      <p>Đã tiến hành kiểm tra về phòng cháy, chữa cháy đối với: {filled(draft.facilityName)}.</p>
      <p>Đại diện: {filled(draft.facilityName)}</p>
      <PrintPeople people={draft.representatives} />

      <h3>1. Nội dung và kết quả kiểm tra:</h3>
      <p className="pc03-text">
        <strong>Nội dung cơ sở trình bày: </strong>{filled(draft.facilityStatement)}
      </p>

      {GROUPS.map(({ title, criteria }) => (
        <section key={title}>
          <h4>{title}</h4>
          <ul>
            {criteria.map(({ code, text: description }) => {
              const { result, note } = draft.items[code];
              const label = RESULTS.find(({ value }) => value === result)?.label ?? 'Chưa đánh giá';

              return (
                <li key={code}>
                  {code} · {description} <strong>{label}</strong>
                  {note.trim() && <div className="pc03-text">Ghi chú: {note.trim()}</div>}
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {draft.previousRemediation.trim() && (
        <p className="pc03-text">
          <strong>Kết quả khắc phục kiến nghị lần trước: </strong>{draft.previousRemediation.trim()}
        </p>
      )}

      <h3>2. Kiến nghị và biện pháp xử lý:</h3>
      <p className="pc03-text">{filled(draft.recommendation)}</p>
      {draft.remediationDeadline && (
        <p>Hạn khắc phục: {draft.remediationDeadline.split('-').reverse().join('/')}.</p>
      )}

      <p>
        Biên bản được lập xong hồi {printDateTime(draft.finishedAt)}, gồm {filled(draft.pageCount)} trang,
        được lập thành {filled(draft.copyCount)} bản, mỗi bên liên quan giữ 01 bản, đã đọc lại cho mọi người
        cùng nghe, công nhận đúng và nhất trí ký tên dưới đây.
      </p>

      <div className="pc03-signatures">
        <div>
          <strong>ĐẠI DIỆN CƠ SỞ</strong>
          <div><em>(Ký, đóng dấu, ghi rõ họ tên)</em></div>
        </div>
        <div>
          <strong>NGƯỜI CÓ LIÊN QUAN</strong>
          <div><em>(Ký, ghi rõ họ tên)</em></div>
        </div>
        <div>
          <strong>ĐẠI DIỆN ĐOÀN KIỂM TRA</strong>
          <div><em>(Ký, ghi rõ họ tên, chức vụ)</em></div>
        </div>
      </div>
    </article>
  );
}