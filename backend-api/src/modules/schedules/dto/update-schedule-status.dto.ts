import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { ScheduleStatus } from '../schedule-rules';

export class UpdateScheduleStatusDto {
  @ApiProperty({
    enum: ScheduleStatus,
    description: 'Trạng thái mới của lịch kiểm tra (không cho phép đặt trực tiếp COMPLETED)',
    example: ScheduleStatus.IN_PROGRESS,
  })
  @IsEnum(ScheduleStatus, {
    message: 'status phải thuộc các giá trị: PLANNED, IN_PROGRESS, COMPLETED, OVERDUE, CANCELLED',
  })
  status: ScheduleStatus;

  @ApiPropertyOptional({
    description: 'Ghi chú lý do dời lịch hoặc hủy lịch (bắt buộc khi dời ngày hoặc hủy)',
    example: 'Cơ sở đề nghị dời lịch sang tuần sau do bảo trì hệ thống điện',
  })
  @IsOptional()
  @IsString({ message: 'rescheduleNote phải là chuỗi ký tự' })
  @MaxLength(500, { message: 'rescheduleNote tối đa 500 ký tự' })
  rescheduleNote?: string;

  @ApiPropertyOptional({
    description: 'Ngày dự kiến mới nếu dời lịch (định dạng ISO 8601)',
    example: '2026-12-15T08:30:00.000Z',
  })
  @IsOptional()
  @IsDateString({}, { message: 'plannedDate phải là chuỗi ngày giờ ISO 8601 hợp lệ' })
  plannedDate?: string;
}
