import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { VIOLATION_DECISIONS, ViolationDecision } from '../violation-rules';

export class VerifyResolveDto {
  @ApiProperty({
    enum: VIOLATION_DECISIONS,
    description: 'Quyết định nghiệm thu: APPROVED hoặc REJECTED',
    example: 'APPROVED',
  })
  @IsIn(VIOLATION_DECISIONS, {
    message: 'decision phải là APPROVED hoặc REJECTED',
  })
  decision: ViolationDecision;

  @ApiPropertyOptional({
    description: 'Ghi chú nghiệm thu (bắt buộc khi REJECTED)',
    example: 'Ảnh chưa thể hiện thiết bị đã được thay thế.',
  })
  @IsOptional()
  @IsString({ message: 'reviewNote phải là chuỗi ký tự' })
  @MaxLength(1000, { message: 'reviewNote tối đa 1000 ký tự' })
  reviewNote?: string;
}
