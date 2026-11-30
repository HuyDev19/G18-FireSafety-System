import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { FacilityStatus } from '@prisma/client';
import {
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

export class CreateFacilityDto {
  @ApiPropertyOptional({
    example: 'CS-HCM-0099',
    description: 'Mã cơ sở PCCC (nếu để trống hệ thống tự sinh)',
  })
  @IsOptional()
  @IsString()
  code?: string;

  @ApiProperty({ example: 'Công ty Cổ phần Sản xuất Nhựa Duy Tân' })
  @IsString()
  @IsNotEmpty({ message: 'Tên cơ sở không được để trống' })
  name: string;

  @ApiProperty({ description: 'ID loại hình cơ sở (FacilityType)' })
  @IsUUID('all', { message: 'facilityTypeId phải là UUID hợp lệ' })
  @IsNotEmpty({ message: 'Loại hình cơ sở không được để trống' })
  facilityTypeId: string;

  @ApiProperty({ example: '298 Hồ Học Lãm' })
  @IsString()
  @IsNotEmpty({ message: 'Địa chỉ không được để trống' })
  address: string;

  @ApiProperty({ example: 'Phường An Lạc' })
  @IsString()
  @IsNotEmpty({ message: 'Phường/Xã không được để trống' })
  ward: string;

  @ApiProperty({ example: 'Quận Bình Tân' })
  @IsString()
  @IsNotEmpty({ message: 'Quận/Huyện không được để trống' })
  district: string;

  @ApiPropertyOptional({ example: 'TP. Hồ Chí Minh', default: 'TP. Hồ Chí Minh' })
  @IsOptional()
  @IsString()
  province?: string = 'TP. Hồ Chí Minh';

  @ApiProperty({ example: 1500, description: 'Tổng diện tích sàn (m2)' })
  @IsNumber({}, { message: 'Diện tích phải là số' })
  @Min(1, { message: 'Diện tích phải lớn hơn 0' })
  areaM2: number;

  @ApiProperty({ example: 3, description: 'Số tầng công trình' })
  @IsInt({ message: 'Số tầng phải là số nguyên' })
  @Min(1, { message: 'Số tầng tối thiểu là 1' })
  floors: number;

  @ApiPropertyOptional({ example: 2018 })
  @IsOptional()
  @IsInt()
  @Min(1900)
  @Max(2100)
  builtYear?: number;

  @ApiProperty({ example: 'Lê Văn C' })
  @IsString()
  @IsNotEmpty({ message: 'Tên chủ cơ sở không được để trống' })
  ownerName: string;

  @ApiProperty({ example: '0901234567' })
  @IsString()
  @IsNotEmpty({ message: 'Số điện thoại chủ cơ sở không được để trống' })
  ownerPhone: string;

  @ApiPropertyOptional({ example: 'lienhe@duytan.com' })
  @IsOptional()
  @IsEmail({}, { message: 'Email chủ cơ sở không đúng định dạng' })
  ownerEmail?: string;

  @ApiPropertyOptional({ description: 'ID tài khoản cán bộ được phân công phụ trách' })
  @IsOptional()
  @IsUUID('all', { message: 'assignedInspectorId phải là UUID hợp lệ' })
  assignedInspectorId?: string;

  @ApiProperty({ example: 10.7285, description: 'Vĩ độ GPS (-90 đến 90)' })
  @IsNumber({}, { message: 'Vĩ độ (latitude) phải là số' })
  @Min(-90)
  @Max(90)
  latitude: number;

  @ApiProperty({ example: 106.6122, description: 'Kinh độ GPS (-180 đến 180)' })
  @IsNumber({}, { message: 'Kinh độ (longitude) phải là số' })
  @Min(-180)
  @Max(180)
  longitude: number;

  @ApiPropertyOptional({ enum: FacilityStatus, default: FacilityStatus.ACTIVE })
  @IsOptional()
  @IsEnum(FacilityStatus)
  status?: FacilityStatus;
}
