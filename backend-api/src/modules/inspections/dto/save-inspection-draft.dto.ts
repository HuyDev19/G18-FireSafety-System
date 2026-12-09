import {
  ApiProperty,
  ApiPropertyOptional,
} from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class InspectionItemDto {
  @ApiProperty({
    description: 'ID tiêu chí kiểm tra (UUID)',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @IsUUID('4', { message: 'criteriaId phải là UUID hợp lệ' })
  criteriaId: string;

  @ApiProperty({
    enum: ['PASS', 'FAIL', 'NA'],
    description: 'Kết quả đánh giá tiêu chí: PASS/FAIL/NA',
    example: 'PASS',
  })
  @IsEnum(['PASS', 'FAIL', 'NA'], {
    message: 'result phải là PASS, FAIL hoặc NA',
  })
  result: 'PASS' | 'FAIL' | 'NA';

  @ApiPropertyOptional({
    description: 'Ghi chú cho tiêu chí',
    example: 'Bình chữa cháy hết hạn kiểm định',
  })
  @IsOptional()
  @IsString({ message: 'note phải là chuỗi ký tự' })
  @MaxLength(1000, { message: 'note tối đa 1000 ký tự' })
  note?: string;

  @ApiPropertyOptional({
    description: 'Danh sách URL ảnh minh chứng (tối đa 10)',
    example: ['https://minio.example.com/evidence/1.jpg'],
  })
  @IsOptional()
  @IsArray({ message: 'imageUrls phải là mảng' })
  @ArrayMaxSize(10, { message: 'imageUrls tối đa 10 ảnh' })
  @IsString({ each: true, message: 'mỗi phần tử imageUrls phải là chuỗi' })
  imageUrls?: string[];
}

export class SaveInspectionDraftDto {
  @ApiPropertyOptional({
    description: 'Danh sách người tham gia kiểm tra (tối đa 20)',
    example: ['Nguyễn Văn A', 'Trần Thị B'],
  })
  @IsOptional()
  @IsArray({ message: 'attendees phải là mảng' })
  @ArrayMaxSize(20, { message: 'attendees tối đa 20 người' })
  @IsString({ each: true, message: 'mỗi phần tử attendees phải là chuỗi' })
  @MaxLength(255, { each: true, message: 'tên người tham gia tối đa 255 ký tự' })
  attendees?: string[];

  @ApiPropertyOptional({
    description: 'Họ tên người đại diện cơ sở',
    example: 'Nguyễn Văn C',
  })
  @IsOptional()
  @IsString({ message: 'representativeName phải là chuỗi ký tự' })
  @MaxLength(255, { message: 'representativeName tối đa 255 ký tự' })
  representativeName?: string;

  @ApiPropertyOptional({
    description: 'Chức vụ người đại diện cơ sở',
    example: 'Giám đốc',
  })
  @IsOptional()
  @IsString({ message: 'representativeTitle phải là chuỗi ký tự' })
  @MaxLength(255, { message: 'representativeTitle tối đa 255 ký tự' })
  representativeTitle?: string;

  @ApiPropertyOptional({
    description: 'Tên cơ quan cấp trên trực tiếp',
    example: 'Công An TP. Hồ Chí Minh',
  })
  @IsOptional()
  @IsString({ message: 'parentAgencyName phải là chuỗi ký tự' })
  @MaxLength(255, { message: 'parentAgencyName tối đa 255 ký tự' })
  parentAgencyName?: string;

  @ApiPropertyOptional({
    description: 'Tên cơ quan chủ trì kiểm tra',
    example: 'Phòng Cảnh sát PCCC và CNCH',
  })
  @IsOptional()
  @IsString({ message: 'inspectingAgencyName phải là chuỗi ký tự' })
  @MaxLength(255, { message: 'inspectingAgencyName tối đa 255 ký tự' })
  inspectingAgencyName?: string;

  @ApiPropertyOptional({
    description: 'Nội dung cơ sở trình bày về công tác PCCC',
    example: 'Cơ sở đã trang bị đầy đủ bình chữa cháy.',
  })
  @IsOptional()
  @IsString({ message: 'facilityStatement phải là chuỗi ký tự' })
  facilityStatement?: string;

  @ApiPropertyOptional({
    description: 'Kết quả khắc phục các lần kiểm tra trước',
    example: 'Đã khắc phục hết các vi phạm lần trước.',
  })
  @IsOptional()
  @IsString({ message: 'previousRemedyResult phải là chuỗi ký tự' })
  previousRemedyResult?: string;

  @ApiPropertyOptional({
    description: 'Kết luận chung của biên bản',
    example: 'Đáp ứng yêu cầu PCCC.',
  })
  @IsOptional()
  @IsString({ message: 'conclusion phải là chuỗi ký tự' })
  conclusion?: string;

  @ApiPropertyOptional({
    description: 'Khuyến nghị khắc phục',
    example: 'Nâng cấp hệ thống báo cháy tại tầng 2.',
  })
  @IsOptional()
  @IsString({ message: 'recommendation phải là chuỗi ký tự' })
  recommendation?: string;

  @ApiPropertyOptional({
    description: 'Hạn khắc phục vi phạm (ISO date)',
    example: '2026-12-20',
  })
  @IsOptional()
  @IsDateString({}, { message: 'remediationDeadline phải là chuỗi ngày ISO hợp lệ' })
  remediationDeadline?: string;

  @ApiPropertyOptional({
    description: 'Thời gian hoàn tất biên bản tại hiện trường (ISO date)',
    example: '2026-12-10T14:30:00.000Z',
  })
  @IsOptional()
  @IsDateString({}, { message: 'finishedAt phải là chuỗi ngày giờ ISO hợp lệ' })
  finishedAt?: string;

  @ApiPropertyOptional({
    description: 'Danh sách chi tiết đánh giá từng tiêu chí',
    type: [InspectionItemDto],
  })
  @IsOptional()
  @IsArray({ message: 'items phải là mảng' })
  @ValidateNested({ each: true })
  @Type(() => InspectionItemDto)
  items?: InspectionItemDto[];
}
