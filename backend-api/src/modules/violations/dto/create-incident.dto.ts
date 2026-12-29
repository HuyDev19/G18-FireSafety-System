import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';
import { INCIDENT_TYPES, IncidentType } from '../violation-rules';

export class CreateIncidentDto {
  @ApiProperty({ description: 'ID cơ sở PCCC (UUID)' })
  @IsUUID('4', { message: 'facilityId phải là UUID hợp lệ' })
  facilityId: string;

  @ApiPropertyOptional({
    enum: INCIDENT_TYPES,
    default: 'OTHER',
    description: 'Loại sự cố (chỉ FIRE được cộng điểm rủi ro Nhóm 4)',
  })
  @IsOptional()
  @IsIn(INCIDENT_TYPES, {
    message: 'incidentType phải thuộc: FIRE, ELECTRICAL, LEAK, FALSE_ALARM, OTHER',
  })
  incidentType?: IncidentType;

  @ApiPropertyOptional({ description: 'Thời điểm xảy ra sự cố (ISO 8601)' })
  @IsOptional()
  @IsDateString({}, { message: 'occurredAt phải là chuỗi ngày giờ ISO hợp lệ' })
  occurredAt?: string;

  @ApiProperty({ description: 'Mô tả chi tiết sự cố' })
  @IsString({ message: 'description phải là chuỗi ký tự' })
  @IsNotEmpty({ message: 'Mô tả sự cố không được để trống' })
  @MaxLength(2000, { message: 'description tối đa 2000 ký tự' })
  description: string;

  @ApiPropertyOptional({ default: 0, description: 'Số người thương vong (>= 0)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'casualties phải là số nguyên' })
  @Min(0, { message: 'casualties phải >= 0' })
  casualties?: number;

  @ApiPropertyOptional({ default: 0, description: 'Ước tính thiệt hại (>= 0)' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: 'damageEstimate phải là số' })
  @Min(0, { message: 'damageEstimate phải >= 0' })
  damageEstimate?: number;

  @ApiPropertyOptional({ description: 'Nguyên nhân sơ bộ' })
  @IsOptional()
  @IsString({ message: 'cause phải là chuỗi ký tự' })
  @MaxLength(1000, { message: 'cause tối đa 1000 ký tự' })
  cause?: string;

  @ApiPropertyOptional({ description: 'Biện pháp xử lý ban đầu' })
  @IsOptional()
  @IsString({ message: 'handling phải là chuỗi ký tự' })
  @MaxLength(1000, { message: 'handling tối đa 1000 ký tự' })
  handling?: string;

  @ApiPropertyOptional({ type: [String], description: 'Danh sách URL ảnh (tối đa 10)' })
  @IsOptional()
  @IsArray({ message: 'imageUrls phải là mảng chuỗi' })
  @ArrayMaxSize(10, { message: 'imageUrls tối đa 10 ảnh' })
  @IsString({ each: true, message: 'Mỗi phần tử imageUrls phải là chuỗi' })
  @MaxLength(500, { each: true, message: 'Mỗi URL ảnh tối đa 500 ký tự' })
  @IsUrl(
    { protocols: ['http', 'https'], require_protocol: true },
    {
      each: true,
      message: 'Mỗi đường dẫn ảnh phải là URL http hoặc https hợp lệ',
    },
  )
  imageUrls?: string[];
}
