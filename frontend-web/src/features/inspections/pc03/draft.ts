import { EMPTY_FIELDS, RESULTS, type Field, type Result } from './constants';
import { criterionCode } from './checklist';
import type { Criterion, Inspection, SaveDraft, Schedule } from './pc03.api';

export type Person = { id: string; name: string; title: string };
export type Item = { result: Result | null; note: string; imageUrls: string[] };
export const EMPTY_ITEM: Item = { result: null, note: '', imageUrls: [] };
export type Draft = typeof EMPTY_FIELDS & {
  version: 1;
  updatedAt: string;
  attendees: Person[];
  representatives: Person[];
  items: Record<string, Item>;
};

export function emptyPerson(): Person {
  return { id: Math.random().toString(36).slice(2), name: '', title: '' };
}

// Tên tài khoản có thể kèm chức danh ("Nguyễn Văn A - Cán bộ Kiểm tra"); chức danh chỉ in ở cột Chức vụ.
export function splitTitle(name: string): [string, string] {
  const match = /^(.*?\S)\s+[-–—]\s+(.*)$/.exec(name.trim());
  return match ? [match[1], match[2]] : [name, ''];
}

function emptyDraft(): Draft {
  return {
    ...EMPTY_FIELDS,
    copyCount: '3',
    version: 1,
    updatedAt: '',
    attendees: [emptyPerson()],
    representatives: [emptyPerson()],
    items: {},
  };
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function loadPeople(value: unknown): Person[] {
  const rows = Array.isArray(value) ? value.map((entry) => {
    const person = record(entry);
    return {
      id: text(person.id) || emptyPerson().id,
      name: text(person.name),
      title: text(person.title),
    };
  }) : [];

  return rows.length ? rows : [emptyPerson()];
}

export function readLocal(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

export function parseDraft(value: unknown): Draft {
  const draft = emptyDraft();
  const saved = record(value);
  if (saved.version !== 1) return draft;

  for (const field of Object.keys(EMPTY_FIELDS) as Field[]) draft[field] = text(saved[field]);
  draft.updatedAt = text(saved.updatedAt);
  draft.attendees = loadPeople(saved.attendees);
  draft.representatives = Array.isArray(saved.representatives)
    ? loadPeople(saved.representatives)
    : [{ ...emptyPerson(), name: text(saved.representativeName), title: text(saved.representativeTitle) }];

  // Khôi phục dữ liệu từ bản nháp trước khi có API.
  if (typeof saved.inspectingAgencyName !== 'string' && Array.isArray(saved.attendees)) {
    const agencies = saved.attendees.map((person) => text(record(person).agency).trim()).filter(Boolean);
    draft.inspectingAgencyName = [...new Set(agencies)].join(' – ');
  }

  for (const [key, value] of Object.entries(record(saved.items))) {
    const item = record(value);
    draft.items[key] = {
      result: RESULTS.find(({ value }) => value === item.result)?.value ?? null,
      note: text(item.note),
      imageUrls: Array.isArray(item.imageUrls) ? item.imageUrls.filter((url) => typeof url === 'string') : [],
    };
  }

  return draft;
}

export function withFacility(draft: Draft, facility: Schedule['facility']): Draft {
  const addressParts = [facility.ward, facility.district].filter((part) =>
    part && !facility.address.toLocaleLowerCase('vi').includes(part.toLocaleLowerCase('vi')),
  );

  return {
    ...draft,
    facilityName: facility.name,
    facilityAddress: [facility.address, ...addressParts].filter(Boolean).join(', '),
    facilityManagerName: facility.name,
  };
}

export function migrateCriteriaIds(draft: Draft, criteria: Criterion[]): Draft {
  const items = { ...draft.items };
  for (const criterion of criteria) {
    const code = criterionCode(criterion);
    if (code && items[code]) {
      items[criterion.id] ??= items[code];
      delete items[code];
    }
  }
  return { ...draft, items };
}

const dateTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function localDateTime(iso: string | null) {
  return iso ? dateTime.format(new Date(iso)).replace(' ', 'T') : '';
}

function toIso(value: string) {
  return new Date(value + '+07:00').toISOString();
}

export function draftFromInspection(schedule: Schedule, report: Inspection | null): Draft {
  const draft = withFacility(emptyDraft(), schedule.facility);
  if (!report) {
    draft.attendees[0].name = schedule.inspector.fullName;
    return draft;
  }
  const names = (report.representativeName ?? '').split('\n');
  const titles = (report.representativeTitle ?? '').split('\n');
  const representatives = Array.from({ length: Math.max(names.length, titles.length) }, (_, i) =>
    ({ ...emptyPerson(), name: names[i] ?? '', title: titles[i] ?? '' }),
  );

  return {
    ...draft,
    parentAgencyName: report.parentAgencyName ?? '',
    inspectingAgencyName: report.inspectingAgencyName ?? '',
    attendees: (report.attendees.length ? report.attendees : ['']).map((attendee) => {
      const match = /^(.*?) — (.*)$/.exec(attendee) ?? /^(.*?)(?: - | – )(.*)$/.exec(attendee);
      return { ...emptyPerson(), name: match?.[1] ?? attendee, title: match?.[2] ?? '' };
    }),
    representatives,
    facilityStatement: report.facilityStatement ?? '',
    previousRemediation: report.previousRemedyResult ?? '',
    conclusion: report.conclusion ?? '',
    recommendation: report.recommendation ?? '',
    startedAt: localDateTime(report.startedAt),
    finishedAt: localDateTime(report.finishedAt ?? report.submittedAt),
    remediationDeadline: localDateTime(report.remediationDeadline).slice(0, 10),
    items: Object.fromEntries(report.items.map(({ criteriaId, result, note, imageUrls }) =>
      [criteriaId, { result, note: note ?? '', imageUrls }],
    )),
  };
}

export function draftPayload(draft: Draft, criteria: Criterion[]): SaveDraft {
  const representatives = draft.representatives.filter(({ name, title }) => name.trim() || title.trim());
  return {
    parentAgencyName: draft.parentAgencyName.trim(),
    inspectingAgencyName: draft.inspectingAgencyName.trim(),
    attendees: draft.attendees.filter(({ name }) => name.trim()).map(({ name, title }) =>
      [name.trim(), title.trim()].filter(Boolean).join(' — '),
    ),
    representativeName: representatives.map(({ name }) => name.trim()).join('\n'),
    representativeTitle: representatives.map(({ title }) => title.trim()).join('\n'),
    facilityStatement: draft.facilityStatement.trim(),
    previousRemedyResult: draft.previousRemediation.trim(),
    conclusion: draft.conclusion.trim(),
    recommendation: draft.recommendation.trim(),
    finishedAt: draft.finishedAt ? toIso(draft.finishedAt) : undefined,
    remediationDeadline: draft.remediationDeadline ? toIso(draft.remediationDeadline + 'T23:59:59.999') : undefined,
    items: criteria.flatMap(({ id }) => {
      const item = draft.items[id];
      return item?.result ? [{ criteriaId: id, result: item.result, note: item.note.trim(), imageUrls: item.imageUrls }] : [];
    }),
  };
}
