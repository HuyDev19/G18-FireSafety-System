import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDateString, IsEnum, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { InspectionType, ScheduleStatus } from '../schedule-rules';

export class QuerySchedulesDto {
  @ApiPropertyOptional({
    description: 'Lọc từ ngày (ISO 8601)',
    example: '2026-12-01T00:00:00.000Z',
  })
  @IsOptional()
  @IsDateString({}, { message: 'fromDate phải là chuỗi ngày giờ ISO 8601 hợp lệ' })
  fromDate?: string;

  @ApiPropertyOptional({
    description: 'Lọc đến ngày (ISO 8601)',
    example: '2026-12-31T23:59:59.999Z',
  })
  @IsOptional()
  @IsDateString({}, { message: 'toDate phải là chuỗi ngày giờ ISO 8601 hợp lệ' })
  toDate?: string;

  @ApiPropertyOptional({
    enum: ScheduleStatus,
    description: 'Lọc theo trạng thái lịch kiểm tra',
  })
  @IsOptional()
  @IsEnum(ScheduleStatus, {
    message: 'status phải thuộc các giá trị: PLANNED, IN_PROGRESS, COMPLETED, OVERDUE, CANCELLED',
  })
  status?: ScheduleStatus;

  @ApiPropertyOptional({
    enum: InspectionType,
    description: 'Lọc theo loại kiểm tra',
  })
  @IsOptional()
  @IsEnum(InspectionType, {
    message:
      'inspectionType phải thuộc các giá trị: PERIODIC, SURPRISE, REINSPECTION',
  })
  inspectionType?: InspectionType;

  @ApiPropertyOptional({ description: 'Lọc theo ID cơ sở (UUID)' })
  @IsOptional()
  @IsUUID('4', { message: 'facilityId phải là UUID hợp lệ' })
  facilityId?: string;

  @ApiPropertyOptional({ description: 'Lọc theo ID cán bộ kiểm tra (UUID, bỏ qua nếu là INSPECTOR)' })
  @IsOptional()
  @IsUUID('4', { message: 'inspectorId phải là UUID hợp lệ' })
  inspectorId?: string;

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
