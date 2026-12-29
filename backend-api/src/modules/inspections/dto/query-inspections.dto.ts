import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';

export const INSPECTION_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'APPROVED',
  'REJECTED',
] as const;

export type InspectionStatusFilter = (typeof INSPECTION_STATUSES)[number];

export class QueryInspectionsDto {
  @ApiProperty({ description: 'ID cơ sở cần xem danh sách biên bản (UUID)' })
  @IsUUID(undefined, { message: 'facilityId phải là UUID hợp lệ' })
  facilityId!: string;

  @ApiPropertyOptional({ default: 1, description: 'Trang hiện tại' })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'page phải là số nguyên' })
  @Min(1, { message: 'page tối thiểu là 1' })
  page?: number = 1;

  @ApiPropertyOptional({
    default: 20,
    description: 'Số bản ghi mỗi trang (1-100)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit phải là số nguyên' })
  @Min(1, { message: 'limit tối thiểu là 1' })
  @Max(100, { message: 'limit tối đa là 100' })
  limit?: number = 20;

  @ApiPropertyOptional({
    enum: INSPECTION_STATUSES,
    description: 'Lọc theo trạng thái biên bản (không áp dụng cho OWNER)',
  })
  @IsOptional()
  @IsIn(INSPECTION_STATUSES, {
    message: 'status phải thuộc: DRAFT, SUBMITTED, APPROVED, REJECTED',
  })
  status?: InspectionStatusFilter;
}
