import type { RoleCode } from '../../types/pccc.types';

const fieldLabels: Record<string, string> = {
  code: 'Mã cơ sở',
  name: 'Tên cơ sở',
  facilityTypeCode: 'Mã loại hình',
  address: 'Địa chỉ',
  ward: 'Phường/Xã',
  district: 'Quận/Huyện',
  province: 'Tỉnh/Thành phố',
  areaM2: 'Diện tích sàn (m²)',
  floors: 'Số tầng',
  builtYear: 'Năm xây dựng',
  ownerName: 'Tên chủ cơ sở',
  ownerPhone: 'Số điện thoại chủ cơ sở',
  ownerEmail: 'Email chủ cơ sở',
  latitude: 'Vĩ độ',
  longitude: 'Kinh độ',
};

export function canImportFacilitiesExcel(role: RoleCode | null | undefined): boolean {
  return role === 'ADMIN' || role === 'INSPECTOR';
}

export function facilityImportFieldLabel(field: string): string {
  return fieldLabels[field] ?? field;
}
