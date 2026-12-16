import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  DOCUMENT_EXPIRY_STATUSES,
  DOCUMENT_TYPES,
  DocumentExpiryStatus,
  DocumentType,
} from '../document-rules';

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

export class QueryFacilityDocumentsDto {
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

  @ApiPropertyOptional({ description: 'Tìm theo tiêu đề, số văn bản hoặc cơ quan cấp' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @ApiPropertyOptional({ enum: DOCUMENT_TYPES, description: 'Lọc theo loại hồ sơ' })
  @IsOptional()
  @IsIn(DOCUMENT_TYPES)
  docType?: DocumentType;

  @ApiPropertyOptional({
    enum: DOCUMENT_EXPIRY_STATUSES,
    description: 'Lọc theo trạng thái hiệu lực (NO_EXPIRY, VALID, EXPIRING_SOON, EXPIRED)',
  })
  @IsOptional()
  @IsIn(DOCUMENT_EXPIRY_STATUSES)
  expiryStatus?: DocumentExpiryStatus;

  @ApiPropertyOptional({
    example: 30,
    description: 'Lọc hồ sơ sắp hết hạn trong vòng N ngày tới',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(3650)
  expiringWithinDays?: number;

  @ApiPropertyOptional({
    default: true,
    description: 'Khi lọc expiringWithinDays, có bao gồm hồ sơ đã hết hạn hay không (mặc định true)',
  })
  @IsOptional()
  @Transform(parseQueryBoolean)
  @IsBoolean()
  includeExpired?: boolean;
}

export class QueryDocumentsDto extends QueryFacilityDocumentsDto {
  @ApiPropertyOptional({ description: 'Lọc theo ID cơ sở PCCC (UUID)' })
  @IsOptional()
  @IsUUID('4', { message: 'facilityId phải là UUID hợp lệ' })
  facilityId?: string;
}
