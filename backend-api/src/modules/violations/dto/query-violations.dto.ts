import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { VIOLATION_SEVERITIES, VIOLATION_STATUSES } from '../violation-rules';

export class QueryViolationsDto {
  @ApiPropertyOptional({ description: 'Lọc theo ID cơ sở (UUID)' })
  @IsOptional()
  @IsUUID('4', { message: 'facilityId phải là UUID hợp lệ' })
  facilityId?: string;

  @ApiPropertyOptional({
    enum: VIOLATION_STATUSES,
    description: 'Lọc theo trạng thái vi phạm',
  })
  @IsOptional()
  @IsIn(VIOLATION_STATUSES, {
    message: 'status phải thuộc: OPEN, FIXING, RESOLVED, OVERDUE',
  })
  status?: (typeof VIOLATION_STATUSES)[number];

  @ApiPropertyOptional({
    enum: VIOLATION_SEVERITIES,
    description: 'Lọc theo mức độ nghiêm trọng',
  })
  @IsOptional()
  @IsIn(VIOLATION_SEVERITIES, {
    message: 'severity phải thuộc: MINOR, MAJOR, CRITICAL',
  })
  severity?: (typeof VIOLATION_SEVERITIES)[number];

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
