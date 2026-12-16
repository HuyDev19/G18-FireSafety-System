import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class VerifyPc03QueryDto {
  @ApiProperty({
    description: 'Mã SHA-256 (64 ký tự hex) in trên mã QR biên bản PC03',
    example: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  })
  @IsOptional()
  @IsString({ message: 'pdfHash phải là chuỗi ký tự' })
  @MaxLength(128, { message: 'pdfHash vượt quá độ dài cho phép' })
  pdfHash?: string;
}
