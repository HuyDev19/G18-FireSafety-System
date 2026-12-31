import type { RemediationGroupCode } from './remediation.groups';

export interface Declaration {
  measure: string;
  completedOn: string;
  performer: string;
  documentNumber: string;
  remarks: string;
  confirmed: boolean;
  /** Nhóm chủ cơ sở chọn tay; null là dùng nhóm hệ thống nhận diện. */
  group: RemediationGroupCode | null;
  /** Giá trị các ô nhập của khối riêng theo nhóm. */
  details: Record<string, string>;
}

export const emptyDeclaration: Declaration = {
  measure: '',
  completedOn: '',
  performer: '',
  documentNumber: '',
  remarks: '',
  confirmed: false,
  group: null,
  details: {},
};

export type PhotoState = 'ready' | 'sending' | 'sent' | 'failed';

export interface ReportPhoto {
  key: string;
  file: File;
  caption: string;
  state: PhotoState;
  error?: string;
}

export const maxPhotos = 10;
export const maxPhotoBytes = 10 * 1024 * 1024;

export function localDay(date: Date): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function formatIsoDayToDisplay(isoDay: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDay.trim());
  if (!match) return isoDay;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function formatDateTimeDdMmYyyy(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
