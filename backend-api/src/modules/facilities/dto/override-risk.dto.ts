import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { RiskLevelCode } from '@prisma/client';
import { IsBoolean, IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, Max, Min } from 'class-validator';

export class OverrideRiskDto {
  @ApiProperty({ enum: RiskLevelCode, description: 'Mức độ nguy hiểm ghi đè thủ công' })
  @IsEnum(RiskLevelCode, { message: 'Mức độ nguy hiểm phải là LOW, MEDIUM hoặc HIGH' })
  riskLevel: RiskLevelCode;

  @ApiPropertyOptional({
    example: 75,
    description: 'Điểm rủi ro thủ công (0-100); nếu bỏ trống sẽ giữ nguyên hoặc ánh xạ theo mức rủi ro',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  riskScore?: number;

  @ApiProperty({
    example: 'Cơ sở đang sửa chữa lớn hệ thống bơm chữa cháy, tạm nâng mức nguy cơ cao',
    description: 'Lý do bắt buộc khi can thiệp điểm/mức rủi ro thủ công',
  })
  @IsString()
  @IsNotEmpty({ message: 'Lý do ghi đè điểm rủi ro không được để trống' })
  reason: string;

  @ApiPropertyOptional({
    default: true,
    description: 'Bật hoặc tắt khóa ghi đè thủ công (mặc định true)',
  })
  @IsOptional()
  @IsBoolean()
  riskOverridden?: boolean = true;
}
