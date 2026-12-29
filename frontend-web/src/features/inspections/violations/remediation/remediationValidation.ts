import type { Violation } from '../violations.types';
import { COMMON_FIELDS } from './remediation.config';
import { getExtraBlock } from './remediation.fields';
import type { ExtraField } from './remediation.fields';
import { effectiveGroup } from './remediation.groups';
import { localDay } from './remediationTypes';
import type { Declaration } from './remediationTypes';

/** Khóa là tên trường chung, hoặc "details.<khóa>" với trường riêng của nhóm. */
export type FieldErrors = Record<string, string>;
export type RemediableViolation = Pick<Violation, 'description' | 'criteria' | 'createdAt'>;

export const detailKey = (key: string) => `details.${key}`;

function detailError(field: ExtraField, details: Declaration['details'], fields: readonly ExtraField[]): string {
  const value = (details[field.key] ?? '').trim();
  if (!value) return field.required ? 'Vui lòng không để trống mục này.' : '';
  const today = localDay(new Date());

  switch (field.type) {
    case 'text':
      return value.length > field.maxLength ? `Tối đa ${field.maxLength} ký tự.` : '';
    case 'number': {
      const number = Number(value);
      if (!Number.isFinite(number)) return 'Hãy nhập một số hợp lệ.';
      if (field.integer && !Number.isInteger(number)) return 'Hãy nhập số nguyên.';
      return number < field.min || number > field.max
        ? `Hãy nhập số từ ${field.min.toLocaleString('vi-VN')} đến ${field.max.toLocaleString('vi-VN')}.`
        : '';
    }
    case 'select':
      if (!field.options.some(option => option.value === value)) return 'Hãy chọn một mục trong danh sách.';
      return field.mustBe && value !== field.mustBe.value ? field.mustBe.message : '';
    case 'date': {
      if (field.rule === 'PAST' && value > today) return 'Ngày này không được sau hôm nay.';
      const start = field.after ? details[field.after] : '';
      if (start && value <= start) {
        const label = fields.find(item => item.key === field.after)?.label.toLowerCase();
        return `Phải sau ${label}.`;
      }
      return field.rule === 'FUTURE' && value < today ? 'Ngày này đã qua, hồ sơ sẽ không còn hiệu lực.' : '';
    }
  }
}

export function validateRemediation(data: Declaration, violation: RemediableViolation): FieldErrors {
  const errors: FieldErrors = {};
  for (const field of COMMON_FIELDS) {
    if (field.required && !data[field.key].trim()) errors[field.key] = 'Vui lòng không để trống mục này.';
  }
  if (!errors.measure && data.measure.trim().length < 20) {
    errors.measure = 'Biện pháp đã thực hiện cần ít nhất 20 ký tự.';
  }
  if (!errors.completedOn && (data.completedOn < localDay(new Date(violation.createdAt)) || data.completedOn > localDay(new Date()))) {
    errors.completedOn = 'Ngày hoàn thành phải từ ngày lập vi phạm đến hôm nay.';
  }
  const fields = getExtraBlock(effectiveGroup(data.group, violation))?.fields ?? [];
  for (const field of fields) {
    const message = detailError(field, data.details, fields);
    if (message) errors[detailKey(field.key)] = message;
  }
  if (!data.confirmed) errors.confirmed = 'Hãy xác nhận thông tin và hình ảnh là đúng sự thật.';
  return errors;
}
