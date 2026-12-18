export interface Declaration {
  measure: string;
  completedOn: string;
  performer: string;
  documentNumber: string;
  remarks: string;
  confirmed: boolean;
}

export const emptyDeclaration: Declaration = {
  measure: '',
  completedOn: '',
  performer: '',
  documentNumber: '',
  remarks: '',
  confirmed: false,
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
export const uploadPhotoGuide =
  'Vui lòng tải lên: ảnh toàn cảnh khu vực đã khắc phục, ảnh cận cảnh hạng mục khắc phục, hóa đơn/phiếu mua thiết bị, và ảnh hạn sử dụng/tem kiểm định ghi trên thiết bị (ví dụ hạn trên bình chữa cháy).';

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

export function validateDeclaration(data: Declaration, createdAt: string): string {
  if (data.measure.trim().length < 20) return 'Biện pháp đã thực hiện cần ít nhất 20 ký tự.';
  if (!data.completedOn || data.completedOn < localDay(new Date(createdAt)) || data.completedOn > localDay(new Date())) {
    return 'Ngày hoàn thành phải từ ngày lập vi phạm đến hôm nay.';
  }
  if (!data.performer.trim()) return 'Hãy nhập tên đơn vị hoặc người thực hiện.';
  if (!data.confirmed) return 'Hãy xác nhận thông tin và hình ảnh là đúng sự thật.';
  return '';
}
