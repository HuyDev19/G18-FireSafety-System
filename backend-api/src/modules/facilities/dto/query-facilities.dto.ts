import { ApiPropertyOptional } from '@nestjs/swagger';
import { FacilityStatus, RiskLevelCode } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsInt, IsOptional, IsString, IsUUID, Min } from 'class-validator';

export class QueryFacilitiesDto {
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
  limit?: number = 20;

  @ApiPropertyOptional({ description: 'Tìm theo mã, tên cơ sở, địa chỉ hoặc chủ cơ sở' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ description: 'Lọc theo quận/huyện' })
  @IsOptional()
  @IsString()
  district?: string;

  @ApiPropertyOptional({ description: 'Lọc theo phường/xã' })
  @IsOptional()
  @IsString()
  ward?: string;

  @ApiPropertyOptional({ description: 'Lọc theo ID loại hình cơ sở' })
  @IsOptional()
  @IsUUID('all')
  facilityTypeId?: string;

  @ApiPropertyOptional({ enum: RiskLevelCode, description: 'Lọc theo mức độ nguy hiểm' })
  @IsOptional()
  @IsEnum(RiskLevelCode)
  riskLevel?: RiskLevelCode;

  @ApiPropertyOptional({ enum: FacilityStatus, description: 'Lọc theo trạng thái hoạt động' })
  @IsOptional()
  @IsEnum(FacilityStatus)
  status?: FacilityStatus;

  @ApiPropertyOptional({ description: 'Chỉ lấy cơ sở đang có vi phạm chưa khắc phục' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  hasOpenViolation?: boolean;

  @ApiPropertyOptional({ description: 'Chỉ lấy cơ sở quá hạn kiểm tra' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  overdueInspection?: boolean;
}
