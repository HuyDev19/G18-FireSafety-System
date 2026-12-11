import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';

export class ApproveInspectionDto {
  @ApiProperty({
    enum: ['APPROVED', 'REJECTED'],
    description: 'Quyết định duyệt: APPROVED hoặc REJECTED',
    example: 'APPROVED',
  })
  @IsEnum(['APPROVED', 'REJECTED'], {
    message: 'decision phải là APPROVED hoặc REJECTED',
  })
  decision: 'APPROVED' | 'REJECTED';

  @ApiPropertyOptional({
    description: 'Ghi chú phê duyệt / lý do từ chối (bắt buộc khi REJECTED)',
    example: 'Biên bản chưa đầy đủ thông tin.',
  })
  @IsOptional()
  @IsString({ message: 'reviewNote phải là chuỗi ký tự' })
  reviewNote?: string;
}
