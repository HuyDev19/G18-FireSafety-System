import { getExtraBlock } from './remediation.fields';
import { groupFromLabel, groupLabels } from './remediation.groups';
import type { RemediationGroupCode } from './remediation.groups';
import { detailRows } from './remediationData';
import type { DetailRow, RemediationData } from './remediationData';
import { emptyDeclaration, formatIsoDayToDisplay } from './remediationTypes';
import type { Declaration } from './remediationTypes';

export const noteLimit = 1000;
const currentVersion = '[KHAC_PHUC v2]';
const firstVersions = ['[KHAC_PHUC v1]', '[KHAC_PHUC:v1]'];

const labels = {
  measure: 'Biện pháp',
  completedOn: 'Hoàn thành',
  performer: 'Đơn vị thực hiện',
  documentNumber: 'Chứng từ',
  remarks: 'Ghi chú',
  caption: 'Chú thích ảnh',
} as const;
type Field = keyof typeof labels;
const keys = Object.keys(labels) as Field[];

const legacyLabels: Record<Field, string> = {
  measure: 'Biện pháp đã thực hiện',
  completedOn: 'Ngày hoàn thành',
  performer: 'Đơn vị/người thực hiện',
  documentNumber: 'Số chứng từ',
  remarks: 'Ghi chú thêm',
  caption: 'Chú thích ảnh',
};
const groupPrefix = 'Nhóm: ';
const affirmations = ['Cam kết: Có', 'Cam kết: Tôi xác nhận thông tin và hình ảnh là đúng sự thật'];

export interface ParsedRemediationNote {
  version: 1 | 2;
  data: Declaration;
  group: RemediationGroupCode | null;
  extra: DetailRow[];
  caption: string;
}

/** Trình duyệt đổi mỗi "\n" thành "\r\n" khi gửi multipart, nên phải đếm và so khớp theo dạng đó. */
export const wireNote = (note: string) => note.replace(/\r\n?|\n/g, '\r\n');

function parseCompletedDate(raw: string): string | null {
  const value = raw.trim();
  const ddmmyyyy = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (ddmmyyyy) {
    const day = Number(ddmmyyyy[1]);
    const month = Number(ddmmyyyy[2]);
    const year = Number(ddmmyyyy[3]);
    const check = new Date(Date.UTC(year, month - 1, day));
    if (
      check.getUTCFullYear() === year
      && check.getUTCMonth() === month - 1
      && check.getUTCDate() === day
    ) {
      return `${ddmmyyyy[3]}-${ddmmyyyy[2]}-${ddmmyyyy[1]}`;
    }
    return null;
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (iso) {
    const year = Number(iso[1]);
    const month = Number(iso[2]);
    const day = Number(iso[3]);
    const check = new Date(Date.UTC(year, month - 1, day));
    if (
      check.getUTCFullYear() === year
      && check.getUTCMonth() === month - 1
      && check.getUTCDate() === day
    ) {
      return value;
    }
  }
  return null;
}

/**
 * [KHAC_PHUC v2]
 * Nhóm: Phương tiện Chữa cháy ban đầu
 * Biện pháp: ...            (dòng nối tiếp thụt vào 2 dấu cách)
 * #Số bình đã xử lý: 2      (dòng "#" là trường riêng của nhóm)
 * Cam kết: Có
 * Mục tùy chọn bỏ trống thì không ghi dòng tương ứng.
 */
export function buildRemediationNote(data: RemediationData, caption = ''): string {
  const { common } = data;
  const fields: Record<Field, string> = {
    measure: common.measure,
    completedOn: formatIsoDayToDisplay(common.completedOn),
    performer: common.performer,
    documentNumber: common.documentNumber ?? '',
    remarks: common.remarks ?? '',
    caption: caption.trim(),
  };
  return [
    currentVersion,
    groupPrefix + groupLabels[data.group],
    ...keys.filter(key => fields[key])
      .map(key => `${labels[key]}: ${fields[key].replace(/\r\n?/g, '\n').replace(/\n/g, '\n  ')}`),
    ...detailRows(data).map(row => `#${row.label}: ${row.value}`),
    common.confirmed ? affirmations[0] : 'Cam kết: Chưa xác nhận',
  ].join('\n');
}

export function buildSecondaryPhotoNote(index: number, total: number, caption = ''): string {
  const prefix = `[Ảnh ${index + 1}/${total}]`;
  const trimmed = caption.trim();
  return trimmed ? `${prefix} ${trimmed}` : prefix;
}

/** Đọc được cả v1 lẫn v2; trả null khi không phải note khắc phục hoặc note bị sửa hỏng. */
export function parseRemediationNote(note: string | null): ParsedRemediationNote | null {
  if (!note) return null;
  const [header, ...lines] = note.split(/\r?\n/);
  const version = header === currentVersion ? 2 : firstVersions.includes(header) ? 1 : null;
  if (!version || !affirmations.includes(lines.pop() ?? '')) return null;

  const fields: Record<Field, string> = {
    measure: '', completedOn: '', performer: '', documentNumber: '', remarks: '', caption: '',
  };
  let group: RemediationGroupCode | null = null;
  const extra: DetailRow[] = [];
  let current: Field | undefined;

  for (const line of lines) {
    if (line.startsWith('  ') && current) {
      fields[current] += `\n${line.slice(2)}`;
      continue;
    }
    if (version === 2 && line.startsWith(groupPrefix)) {
      group = groupFromLabel(line.slice(groupPrefix.length));
      current = undefined;
      continue;
    }
    const detail = version === 2 && /^#(.+?): (.+)$/.exec(line);
    if (detail) {
      const [, label, value] = detail;
      const config = group && getExtraBlock(group)?.fields.find(field => field.label === label);
      extra.push({ label, value, highlight: Boolean(config && config.highlight) });
      current = undefined;
      continue;
    }
    let matchedPrefix = '';
    current = keys.find(key =>
      [`${labels[key]}: `, `${legacyLabels[key]}: `].some((prefix) => {
        if (!line.startsWith(prefix)) return false;
        matchedPrefix = prefix;
        return true;
      }));
    if (!current || fields[current]) return null;
    fields[current] = line.slice(matchedPrefix.length);
  }

  const completedOn = parseCompletedDate(fields.completedOn);
  if (!fields.measure || !fields.performer || !completedOn) return null;
  const { caption, ...common } = fields;
  return { version, data: { ...emptyDeclaration, ...common, completedOn, confirmed: true, group }, group, extra, caption };
}

export function lengthHint(data: RemediationData, caption: string): string {
  const { measure, performer, documentNumber, remarks } = data.common;
  const longest = [
    { label: labels.measure, length: measure.length },
    { label: labels.performer, length: performer.length },
    { label: labels.documentNumber, length: documentNumber?.length ?? 0 },
    { label: labels.remarks, length: remarks?.length ?? 0 },
    { label: labels.caption, length: caption.trim().length },
    ...detailRows(data).map(row => ({ label: row.label, length: row.value.length })),
  ].reduce((a, b) => (b.length > a.length ? b : a));
  return `Hãy rút gọn trường “${longest.label}” (${longest.length} ký tự).`;
}
