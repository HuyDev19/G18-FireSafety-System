import { getExtraBlock } from './remediation.fields';
import { effectiveGroup } from './remediation.groups';
import type { GroupableViolation, RemediationGroupCode } from './remediation.groups';
import { formatIsoDayToDisplay } from './remediationTypes';
import type { Declaration } from './remediationTypes';

/**
 * Khung JSON remediationData thống nhất với Role 3 và Role 4.
 * Phiên bản 1 là note chữ của Phương án A, không có JSON. Ngày luôn ở dạng YYYY-MM-DD.
 */
export interface RemediationData {
  schemaVersion: 2;
  group: RemediationGroupCode;
  common: {
    measure: string;
    completedOn: string;
    performer: string;
    documentNumber: string | null;
    remarks: string | null;
    confirmed: boolean;
  };
  details: Record<string, string | number>;
}

export interface DetailRow { label: string; value: string; highlight: boolean }

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Bỏ trường trống và khóa không thuộc nhóm, nên details luôn khớp cấu hình của nhóm. */
export function toRemediationData(data: Declaration, violation: GroupableViolation): RemediationData {
  const group = effectiveGroup(data.group, violation);
  const details: RemediationData['details'] = {};
  for (const field of getExtraBlock(group)?.fields ?? []) {
    const value = oneLine(data.details[field.key] ?? '');
    if (value) details[field.key] = field.type === 'number' ? Number(value) : value;
  }
  return {
    schemaVersion: 2,
    group,
    common: {
      measure: data.measure.trim(),
      completedOn: data.completedOn,
      performer: oneLine(data.performer),
      documentNumber: oneLine(data.documentNumber) || null,
      remarks: data.remarks.trim() || null,
      confirmed: data.confirmed,
    },
    details,
  };
}

/** Các dòng "nhãn: giá trị" dùng chung cho màn xem lại, thẻ của cán bộ và note. */
export function detailRows({ group, details }: RemediationData): DetailRow[] {
  return (getExtraBlock(group)?.fields ?? []).flatMap((field) => {
    const raw = details[field.key];
    if (raw === undefined) return [];
    let value = String(raw);
    if (field.type === 'select') value = field.options.find(o => o.value === raw)?.label ?? value;
    if (field.type === 'date') value = formatIsoDayToDisplay(value);
    if (field.type === 'number') {
      value = Number(raw).toLocaleString('vi-VN') + (field.unit ? ` ${field.unit}` : '');
    }
    return [{ label: field.label, value, highlight: Boolean(field.highlight) }];
  });
}
