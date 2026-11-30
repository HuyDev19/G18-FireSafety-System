import { ApiPropertyOptional } from '@nestjs/swagger';
import { FacilityStatus } from '@prisma/client';
import {
  IsEmail,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

export class UpdateFacilityDto {
  @ApiPropertyOptional({ example: 'Công ty Cổ phần Sản xuất Nhựa Duy Tân' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ description: 'ID loại hình cơ sở (FacilityType)' })
  @IsOptional()
  @IsUUID('all', { message: 'facilityTypeId phải là UUID hợp lệ' })
  facilityTypeId?: string;

  @ApiPropertyOptional({ example: '298 Hồ Học Lãm' })
  @IsOptional()
  @IsString()
  address?: string;

  @ApiPropertyOptional({ example: 'Phường An Lạc' })
  @IsOptional()
  @IsString()
  ward?: string;

  @ApiPropertyOptional({ example: 'Quận Bình Tân' })
  @IsOptional()
  @IsString()
  district?: string;

  @ApiPropertyOptional({ example: 'TP. Hồ Chí Minh' })
  @IsOptional()
  @IsString()
  province?: string;

  @ApiPropertyOptional({ example: 1800 })
  @IsOptional()
  @IsNumber()
  @Min(1)
  areaM2?: number;

  @ApiPropertyOptional({ example: 4 })
  @IsOptional()
  @IsInt()
  @Min(1)
  floors?: number;

  @ApiPropertyOptional({ example: 2018 })
  @IsOptional()
  @IsInt()
  @Min(1900)
  @Max(2100)
  builtYear?: number;

  @ApiPropertyOptional({ example: 'Lê Văn C' })
  @IsOptional()
  @IsString()
  ownerName?: string;

  @ApiPropertyOptional({ example: '0901234567' })
  @IsOptional()
  @IsString()
  ownerPhone?: string;

  @ApiPropertyOptional({ example: 'lienhe@duytan.com' })
  @IsOptional()
  @IsEmail({}, { message: 'Email chủ cơ sở không đúng định dạng' })
  ownerEmail?: string;

  @ApiPropertyOptional({ description: 'ID cán bộ phụ trách mới' })
  @IsOptional()
  @IsUUID('all', { message: 'assignedInspectorId phải là UUID hợp lệ' })
  assignedInspectorId?: string | null;

  @ApiPropertyOptional({ example: 10.7285 })
  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @ApiPropertyOptional({ example: 106.6122 })
  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;

  @ApiPropertyOptional({ enum: FacilityStatus })
  @IsOptional()
  @IsEnum(FacilityStatus)
  status?: FacilityStatus;
}
