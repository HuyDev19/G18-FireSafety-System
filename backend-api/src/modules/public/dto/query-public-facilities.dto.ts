import { ApiPropertyOptional } from '@nestjs/swagger';
import { RiskLevelCode } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { PUBLIC_COMPLIANCE_STATUSES, PublicComplianceStatus } from '../public.rules';

export class QueryPublicFacilitiesDto {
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

  @ApiPropertyOptional({
    description: 'Tìm theo mã, tên cơ sở, địa chỉ, phường/xã hoặc quận/huyện',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @ApiPropertyOptional({ description: 'Lọc theo quận/huyện' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  district?: string;

  @ApiPropertyOptional({ description: 'Lọc theo phường/xã' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  ward?: string;

  @ApiPropertyOptional({ description: 'Lọc theo ID loại hình cơ sở (UUID)' })
  @IsOptional()
  @IsUUID('4', { message: 'facilityTypeId phải là UUID hợp lệ' })
  facilityTypeId?: string;

  @ApiPropertyOptional({ enum: RiskLevelCode, description: 'Lọc theo mức độ nguy hiểm' })
  @IsOptional()
  @IsEnum(RiskLevelCode)
  riskLevel?: RiskLevelCode;

  @ApiPropertyOptional({
    enum: PUBLIC_COMPLIANCE_STATUSES,
    description: 'Lọc theo trạng thái tuân thủ công khai',
  })
  @IsOptional()
  @IsIn(PUBLIC_COMPLIANCE_STATUSES)
  complianceStatus?: PublicComplianceStatus;
}
