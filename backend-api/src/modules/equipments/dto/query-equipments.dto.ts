import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { EquipmentCondition, ExpiryStatus } from '../equipment-rules';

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

export class QueryFacilityEquipmentsDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @ApiPropertyOptional({ description: 'Tìm theo tên, mã nhóm, model, serial, vị trí hoặc QR code' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ description: 'Lọc theo mã nhóm thiết bị (EXTINGUISHER, SMOKE_DETECTOR...)' })
  @IsOptional()
  @IsString()
  categoryCode?: string;

  @ApiPropertyOptional({ enum: EquipmentCondition, description: 'Lọc theo tình trạng thiết bị' })
  @IsOptional()
  @IsEnum(EquipmentCondition)
  condition?: EquipmentCondition;

  @ApiPropertyOptional({
    example: 30,
    description: 'Lọc thiết bị có hạn kiểm định trong vòng N ngày tới (bao gồm đã hết hạn nếu includeExpired != false)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(3650)
  expiringWithinDays?: number;

  @ApiPropertyOptional({
    default: true,
    description: 'Khi lọc expiringWithinDays, có bao gồm thiết bị đã quá hạn hay không (mặc định true)',
  })
  @IsOptional()
  @Transform(parseQueryBoolean)
  @IsBoolean()
  includeExpired?: boolean;

  @ApiPropertyOptional({ description: 'Chỉ lấy các thiết bị đã hết hạn kiểm định' })
  @IsOptional()
  @Transform(parseQueryBoolean)
  @IsBoolean()
  expiredOnly?: boolean;

  @ApiPropertyOptional({
    enum: ['VALID', 'EXPIRING_SOON', 'EXPIRED'],
    description: 'Lọc theo trạng thái hạn kiểm định (VALID, EXPIRING_SOON, EXPIRED)',
  })
  @IsOptional()
  @IsIn(['VALID', 'EXPIRING_SOON', 'EXPIRED'])
  expiryStatus?: ExpiryStatus;
}

export class QueryEquipmentsDto extends QueryFacilityEquipmentsDto {
  @ApiPropertyOptional({ description: 'Lọc theo ID cơ sở PCCC (UUID)' })
  @IsOptional()
  @IsUUID('all', { message: 'facilityId phải là UUID hợp lệ' })
  facilityId?: string;

  @ApiPropertyOptional({ description: 'Lọc theo quận/huyện của cơ sở' })
  @IsOptional()
  @IsString()
  district?: string;
}
