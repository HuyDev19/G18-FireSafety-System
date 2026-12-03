import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsEnum, IsOptional, IsUUID } from 'class-validator';
import { InspectionType } from '../schedule-rules';

export class CreateScheduleDto {
  @ApiProperty({
    description: 'ID cơ sở thuộc diện kiểm tra PCCC (UUID)',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @IsUUID('4', { message: 'facilityId phải là UUID hợp lệ' })
  facilityId: string;

  @ApiProperty({
    description: 'ID cán bộ kiểm tra được phân công (UUID)',
    example: '550e8400-e29b-41d4-a716-446655440001',
  })
  @IsUUID('4', { message: 'inspectorId phải là UUID hợp lệ' })
  inspectorId: string;

  @ApiProperty({
    description: 'Ngày dự kiến kiểm tra (định dạng ISO 8601)',
    example: '2026-12-10T08:30:00.000Z',
  })
  @IsDateString({}, { message: 'plannedDate phải là chuỗi ngày giờ ISO 8601 hợp lệ' })
  plannedDate: string;

  @ApiPropertyOptional({
    enum: InspectionType,
    default: InspectionType.PERIODIC,
    description: 'Loại hình kiểm tra: Định kỳ (PERIODIC), Đột xuất (SURPRISE), Tái kiểm tra (REINSPECTION)',
  })
  @IsOptional()
  @IsEnum(InspectionType, {
    message: 'inspectionType phải là PERIODIC, SURPRISE hoặc REINSPECTION',
  })
  inspectionType?: InspectionType = InspectionType.PERIODIC;
}
