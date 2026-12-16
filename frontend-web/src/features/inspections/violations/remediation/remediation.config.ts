import type { Violation } from '../violations.types';
import type { Declaration } from './remediationTypes';

export type CommonFieldKey = keyof Omit<Declaration, 'confirmed'>;

export interface RemediationFieldConfig {
  key: CommonFieldKey;
  label: string;
  type: 'textarea' | 'date' | 'text';
  required: boolean;
  minLength?: number;
  rows?: number;
  placeholder?: string;
  fullWidth?: boolean;
}

export interface ExtraRemediationBlock {
  id: string;
  title: string;
  fields: readonly RemediationFieldConfig[];
}

export const COMMON_FIELDS: readonly RemediationFieldConfig[] = [
  {
    key: 'measure',
    label: 'Biện pháp đã thực hiện (ít nhất 20 ký tự)',
    type: 'textarea',
    required: true,
    minLength: 20,
    rows: 3,
    placeholder: 'Mô tả cụ thể công việc, vật tư hoặc thiết bị đã khắc phục…',
    fullWidth: true,
  },
  {
    key: 'completedOn',
    label: 'Ngày hoàn thành khắc phục',
    type: 'date',
    required: true,
    fullWidth: false,
  },
  {
    key: 'performer',
    label: 'Đơn vị hoặc người thực hiện',
    type: 'text',
    required: true,
    placeholder: 'Ví dụ: Cơ sở tự thực hiện',
    fullWidth: false,
  },
  {
    key: 'documentNumber',
    label: 'Số hóa đơn, biên bản hoặc chứng từ (nếu có)',
    type: 'text',
    required: false,
    placeholder: 'Ví dụ: HD-00124 / BB-NT-02',
    fullWidth: false,
  },
  {
    key: 'remarks',
    label: 'Ghi chú thêm (tùy chọn)',
    type: 'textarea',
    required: false,
    rows: 2,
    placeholder: 'Thông tin bổ sung cho cán bộ kiểm tra (nếu có)…',
    fullWidth: true,
  },
];

/**
 * Điểm mở rộng cho Phương án B theo từng loại/nhóm vi phạm.
 * Hiện giữ cấu hình form chung nên trả về null.
 */
export function getExtraBlock(
  _violation: Pick<Violation, 'id' | 'description' | 'severity' | 'legalBasis'>,
): ExtraRemediationBlock | null {
  return null;
}
