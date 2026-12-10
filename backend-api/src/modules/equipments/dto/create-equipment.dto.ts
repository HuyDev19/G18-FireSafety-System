import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';
import { EquipmentCondition } from '../equipment-rules';

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateFacilityEquipmentDto {
  @ApiProperty({
    example: 'EXTINGUISHER',
    description: 'Mã nhóm thiết bị PCCC (EXTINGUISHER, SMOKE_DETECTOR, FIRE_PUMP, EXIT_LIGHT...)',
  })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'Mã loại thiết bị (categoryCode) không được để trống' })
  categoryCode: string;

  @ApiProperty({ example: 'Bình chữa cháy bột ABC MFZ4' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'Tên thiết bị không được để trống' })
  name: string;

  @ApiPropertyOptional({ example: 'Dragon Powder MFZ4' })
  @IsOptional()
  @IsString()
  brandModel?: string;

  @ApiPropertyOptional({ example: 'SN-2026-0001' })
  @IsOptional()
  @IsString()
  serialNo?: string;

  @ApiPropertyOptional({ example: 4, default: 1, description: 'Số lượng thiết bị' })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Số lượng phải là số nguyên' })
  @Min(1, { message: 'Số lượng tối thiểu là 1' })
  quantity?: number;

  @ApiProperty({ example: 'Hành lang tầng 1 - khu vực lối thoát hiểm' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'Vị trí lắp đặt (locationNote) không được để trống' })
  locationNote: string;

  @ApiPropertyOptional({ example: '2025-01-15T00:00:00.000Z', description: 'Ngày lắp đặt (ISO 8601)' })
  @IsOptional()
  @IsDateString({}, { message: 'installedAt phải là chuỗi ngày giờ ISO 8601 hợp lệ' })
  installedAt?: string;

  @ApiPropertyOptional({ example: '2026-01-15T00:00:00.000Z', description: 'Ngày kiểm định gần nhất (ISO 8601)' })
  @IsOptional()
  @IsDateString({}, { message: 'lastInspectedAt phải là chuỗi ngày giờ ISO 8601 hợp lệ' })
  lastInspectedAt?: string;

  @ApiProperty({
    example: '2027-01-15T00:00:00.000Z',
    description: 'Hạn kiểm định / bảo dưỡng (Cảnh báo trước 30 ngày)',
  })
  @IsDateString({}, { message: 'expiresAt phải là chuỗi ngày giờ ISO 8601 hợp lệ' })
  @IsNotEmpty({ message: 'Hạn kiểm định (expiresAt) không được để trống' })
  expiresAt: string;

  @ApiPropertyOptional({
    enum: EquipmentCondition,
    default: EquipmentCondition.GOOD,
    description: 'Tình trạng thiết bị (GOOD, NEEDS_REPAIR, NEEDS_MAINTENANCE, BROKEN, EXPIRED)',
  })
  @IsOptional()
  @IsEnum(EquipmentCondition, {
    message: 'condition phải thuộc: GOOD, NEEDS_REPAIR, NEEDS_MAINTENANCE, BROKEN, EXPIRED',
  })
  condition?: EquipmentCondition;

  @ApiPropertyOptional({ example: 'QR-EQ-HCM-0001', description: 'Mã QR định danh thiết bị (duy nhất)' })
  @IsOptional()
  @IsString()
  qrCode?: string;
}

export class CreateEquipmentDto extends CreateFacilityEquipmentDto {
  @ApiProperty({ description: 'ID cơ sở PCCC (UUID)' })
  @IsUUID('all', { message: 'facilityId phải là UUID hợp lệ' })
  @IsNotEmpty({ message: 'facilityId không được để trống' })
  facilityId: string;
}
