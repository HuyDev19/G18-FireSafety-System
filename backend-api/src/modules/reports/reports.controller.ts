import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RoleCode } from '@prisma/client';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { QueryDashboardSummaryDto } from './dto/query-dashboard-summary.dto';
import { ReportsService } from './reports.service';

@ApiTags('Báo cáo PCCC')
@ApiBearerAuth('BearerAuth')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('dashboard-summary')
  @Roles(RoleCode.ADMIN, RoleCode.LEADER, RoleCode.INSPECTOR)
  @ApiOperation({ summary: 'Thống kê tổng quan PCCC trong phạm vi phụ trách' })
  dashboardSummary(@CurrentUser() user: AuthenticatedUser, @Query() query: QueryDashboardSummaryDto) {
    return this.reports.dashboardSummary(user, query.period);
  }
}
