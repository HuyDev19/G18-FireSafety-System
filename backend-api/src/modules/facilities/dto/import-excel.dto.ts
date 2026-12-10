import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';
import { RiskLevelCode } from '@prisma/client';

const parseQueryBoolean = ({
  value,
  obj,
  key,
}: {
  value: unknown;
  obj?: Record<string, unknown>;
  key: string;
}) => {
  const raw = obj && key in obj ? obj[key] : value;
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'string') {
    const normalized = raw.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0') return false;
  }
  return raw;
};

export class ImportExcelQueryDto {
  @ApiPropertyOptional({
    default: false,
    description:
      'Nếu true: chỉ kiểm tra hợp lệ từng dòng và trả về danh sách xem trước (Preview), chưa lưu vào CSDL',
  })
  @IsOptional()
  @Transform(parseQueryBoolean)
  @IsBoolean({ message: 'dryRun phải là giá trị boolean (true/false)' })
  dryRun?: boolean;
}

export interface ExcelRowError {
  row: number;
  field: string;
  message: string;
}

export interface ExcelValidatedFacilityRow {
  row: number;
  code: string | null;
  name: string;
  facilityTypeId: string;
  facilityTypeCode: string;
  facilityTypeName: string;
  address: string;
  ward: string;
  district: string;
  province: string;
  areaM2: number;
  floors: number;
  builtYear: number | null;
  ownerName: string;
  ownerPhone: string;
  ownerEmail: string | null;
  latitude: number;
  longitude: number;
  predictedRiskScore: number;
  predictedRiskLevel: RiskLevelCode;
}
