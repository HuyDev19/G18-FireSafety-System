import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { INCIDENT_TYPES, IncidentType } from '../violation-rules';

export class QueryIncidentsDto {
  @ApiPropertyOptional({ description: 'Lọc theo ID cơ sở (UUID)' })
  @IsOptional()
  @IsUUID('4', { message: 'facilityId phải là UUID hợp lệ' })
  facilityId?: string;

  @ApiPropertyOptional({
    enum: INCIDENT_TYPES,
    description: 'Lọc theo loại sự cố',
  })
  @IsOptional()
  @IsIn(INCIDENT_TYPES, {
    message: 'incidentType phải thuộc: FIRE, ELECTRICAL, LEAK, FALSE_ALARM, OTHER',
  })
  incidentType?: IncidentType;

  @ApiPropertyOptional({ description: 'Từ thời điểm xảy ra sự cố (ISO 8601)' })
  @IsOptional()
  @IsDateString({}, { message: 'fromDate phải là chuỗi ngày giờ ISO hợp lệ' })
  fromDate?: string;

  @ApiPropertyOptional({ description: 'Đến thời điểm xảy ra sự cố (ISO 8601)' })
  @IsOptional()
  @IsDateString({}, { message: 'toDate phải là chuỗi ngày giờ ISO hợp lệ' })
  toDate?: string;

  @ApiPropertyOptional({ default: 1, description: 'Trang hiện tại' })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'page phải là số nguyên' })
  @Min(1, { message: 'page tối thiểu là 1' })
  page?: number = 1;

  @ApiPropertyOptional({ default: 20, description: 'Số bản ghi mỗi trang (tối đa 100)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit phải là số nguyên' })
  @Min(1, { message: 'limit tối thiểu là 1' })
  @Max(100, { message: 'limit tối đa là 100' })
  limit?: number = 20;
}
