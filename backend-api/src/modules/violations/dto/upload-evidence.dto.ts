import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class UploadEvidenceDto {
  @ApiProperty({
    type: 'string',
    format: 'binary',
    description: 'Ảnh minh chứng khắc phục (JPG/PNG, tối đa 10MB)',
  })
  file?: unknown;

  @ApiPropertyOptional({ description: 'Ghi chú kèm ảnh minh chứng' })
  @IsOptional()
  @IsString({ message: 'note phải là chuỗi ký tự' })
  @MaxLength(1000, { message: 'note tối đa 1000 ký tự' })
  note?: string;
}
