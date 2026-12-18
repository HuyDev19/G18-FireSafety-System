import type { Declaration } from './remediationTypes';
import { formatIsoDayToDisplay } from './remediationTypes';

export const noteLimit = 1000;
export const noteVersion = '[KHAC_PHUC v1]';
const legacyNoteVersion = '[KHAC_PHUC:v1]';

const labels = {
  measure: 'Biện pháp',
  completedOn: 'Hoàn thành',
  performer: 'Đơn vị thực hiện',
  documentNumber: 'Chứng từ',
  remarks: 'Ghi chú',
  caption: 'Chú thích ảnh',
} as const;

const legacyLabels: Record<Field, string> = {
  measure: 'Biện pháp đã thực hiện',
  completedOn: 'Ngày hoàn thành',
  performer: 'Đơn vị/người thực hiện',
  documentNumber: 'Số chứng từ',
  remarks: 'Ghi chú thêm',
  caption: 'Chú thích ảnh',
};

type Field = keyof typeof labels;
const keys = Object.keys(labels) as Field[];
const affirmation = 'Tôi xác nhận thông tin và hình ảnh là đúng sự thật';

export interface ParsedRemediationNote {
  data: Declaration;
  caption: string;
}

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

export function buildRemediationNote(data: Declaration, caption = ''): string {
  const fields: Record<Field, string> = {
    measure: data.measure,
    completedOn: formatIsoDayToDisplay(data.completedOn),
    performer: data.performer,
    documentNumber: data.documentNumber,
    remarks: data.remarks,
    caption,
  };
  const lines = keys
    .filter(key => fields[key].trim())
    .map(key => `${labels[key]}: ${fields[key].trim().replace(/\r\n?/g, '\n').replace(/\n/g, '\n  ')}`);
  return [noteVersion, ...lines, `Cam kết: ${data.confirmed ? affirmation : 'Chưa xác nhận'}`].join('\n');
}

export function buildSecondaryPhotoNote(index: number, total: number, caption = ''): string {
  const prefix = `[Ảnh ${index + 1}/${total}]`;
  const trimmed = caption.trim();
  return trimmed ? `${prefix} ${trimmed}` : prefix;
}

export function parseRemediationNote(note: string | null): ParsedRemediationNote | null {
  if (!note) return null;
  const [version, ...lines] = note.split(/\r?\n/);
  if (version !== noteVersion && version !== legacyNoteVersion) return null;
  if (lines.pop() !== `Cam kết: ${affirmation}`) return null;

  const fields: Record<Field, string> = {
    measure: '',
    completedOn: '',
    performer: '',
    documentNumber: '',
    remarks: '',
    caption: '',
  };
  let current: Field | undefined;

  for (const line of lines) {
    if (line.startsWith('  ') && current) {
      fields[current] += `\n${line.slice(2)}`;
      continue;
    }
    let matchedPrefix = '';
    current = keys.find((key) => {
      for (const prefix of [`${labels[key]}: `, `${legacyLabels[key]}: `]) {
        if (line.startsWith(prefix)) {
          matchedPrefix = prefix;
          return true;
        }
      }
      return false;
    });
    if (!current || fields[current]) return null;
    fields[current] = line.slice(matchedPrefix.length);
  }

  const normalizedDate = parseCompletedDate(fields.completedOn);
  if (!fields.measure || !fields.performer || !normalizedDate) return null;

  const { caption, ...rest } = fields;
  return {
    data: { ...rest, completedOn: normalizedDate, confirmed: true },
    caption,
  };
}

export function lengthHint(data: Declaration, caption: string): string {
  const fields = { ...data, caption };
  const editable = (['measure', 'performer', 'documentNumber', 'remarks', 'caption'] as const)
    .map(key => ({ label: labels[key], length: fields[key].trim().length }))
    .sort((a, b) => b.length - a.length);
  return `Hãy rút gọn trường “${editable[0].label}” (${editable[0].length} ký tự).`;
}
