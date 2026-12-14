import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import type { DashboardPeriod } from '../dashboard-rules';

export class QueryDashboardSummaryDto {
  @ApiPropertyOptional({ enum: ['month', 'quarter'], default: 'month' })
  @IsOptional()
  @IsIn(['month', 'quarter'], { message: 'Kỳ thống kê phải là tháng hoặc quý.' })
  period: DashboardPeriod = 'month';
}
