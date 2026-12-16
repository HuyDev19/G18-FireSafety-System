import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { DOCUMENT_TYPES, DocumentType } from '../document-rules';

export class UploadDocumentDto {
  @ApiProperty({
    type: 'string',
    format: 'binary',
    description: 'Tệp hồ sơ điện tử (PDF, JPG hoặc PNG, tối đa 10MB)',
  })
  file?: unknown;

  @ApiProperty({
    description: 'ID cơ sở PCCC (UUID)',
    example: 'ff3d39d3-9ee6-442a-845c-ece6df3c4ca0',
  })
  @IsUUID('4', { message: 'facilityId phải là UUID hợp lệ' })
  @IsNotEmpty({ message: 'facilityId không được để trống' })
  facilityId!: string;

  @ApiProperty({
    enum: DOCUMENT_TYPES,
    description: 'Loại hồ sơ pháp lý PCCC',
    example: 'FIRE_PLAN',
  })
  @IsString({ message: 'docType phải là chuỗi ký tự' })
  @IsIn(DOCUMENT_TYPES, {
    message: `docType phải thuộc một trong các giá trị: ${DOCUMENT_TYPES.join(', ')}`,
  })
  docType!: DocumentType;

  @ApiProperty({
    description: 'Tiêu đề hồ sơ / văn bản',
    example: 'Phương án chữa cháy cơ sở năm 2026',
  })
  @IsString({ message: 'title phải là chuỗi ký tự' })
  @IsNotEmpty({ message: 'title không được để trống' })
  @MaxLength(255, { message: 'title tối đa 255 ký tự' })
  title!: string;

  @ApiPropertyOptional({
    description: 'Số hiệu văn bản / giấy phép (nếu có)',
    example: '125/PA-PCCC',
  })
  @IsOptional()
  @IsString({ message: 'docNumber phải là chuỗi ký tự' })
  @MaxLength(100, { message: 'docNumber tối đa 100 ký tự' })
  docNumber?: string;

  @ApiProperty({
    description: 'Ngày ban hành / cấp hồ sơ (ISO 8601)',
    example: '2026-01-15T00:00:00.000Z',
  })
  @IsDateString({}, { message: 'issuedDate phải là định dạng ngày hợp lệ (ISO 8601)' })
  issuedDate!: string;

  @ApiPropertyOptional({
    description: 'Ngày hết hiệu lực (ISO 8601, tùy chọn)',
    example: '2027-01-15T00:00:00.000Z',
  })
  @IsOptional()
  @IsDateString({}, { message: 'expiresAt phải là định dạng ngày hợp lệ (ISO 8601)' })
  expiresAt?: string;

  @ApiPropertyOptional({
    description: 'Cơ quan ban hành / cấp phép',
    example: 'Phòng Cảnh sát PCCC và CNCH - Công an TP.HCM',
  })
  @IsOptional()
  @IsString({ message: 'issuingAuthority phải là chuỗi ký tự' })
  @MaxLength(255, { message: 'issuingAuthority tối đa 255 ký tự' })
  issuingAuthority?: string;
}
