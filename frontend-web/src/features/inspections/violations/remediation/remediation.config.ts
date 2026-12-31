import type { Declaration } from './remediationTypes';

export type CommonFieldKey = keyof Omit<Declaration, 'confirmed' | 'group' | 'details'>;

export interface RemediationFieldConfig {
  key: CommonFieldKey;
  label: string;
  type: 'textarea' | 'date' | 'text';
  required: boolean;
  minLength?: number;
  maxLength?: number;
  rows?: number;
  placeholder?: string;
  fullWidth?: boolean;
}

/** Trường chung của mọi nhóm. maxLength được chọn để note đầy đủ nhất vẫn trong 1000 ký tự. */
export const COMMON_FIELDS: readonly RemediationFieldConfig[] = [
  {
    key: 'measure',
    label: 'Biện pháp đã thực hiện (ít nhất 20 ký tự)',
    type: 'textarea',
    required: true,
    minLength: 20,
    maxLength: 240,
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
    maxLength: 80,
    placeholder: 'Ví dụ: Cơ sở tự thực hiện',
    fullWidth: false,
  },
  {
    key: 'documentNumber',
    label: 'Số hóa đơn, biên bản hoặc chứng từ (nếu có)',
    type: 'text',
    required: false,
    maxLength: 50,
    placeholder: 'Ví dụ: HD-00124 / BB-NT-02',
    fullWidth: false,
  },
  {
    key: 'remarks',
    label: 'Ghi chú thêm (tùy chọn)',
    type: 'textarea',
    required: false,
    maxLength: 120,
    rows: 2,
    placeholder: 'Thông tin bổ sung cho cán bộ kiểm tra (nếu có)…',
    fullWidth: true,
  },
];
