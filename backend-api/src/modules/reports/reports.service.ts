import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { parseAreaCodes } from '../../common/utils/area.util';
import { buildFacilityScopeWhere } from '../../common/utils/facility-scope.util';
import { queryDashboard } from './dashboard-queries';
import { completionRate, dashboardWindows, DashboardPeriod } from './dashboard-rules';
import type { DashboardSummaryResponse } from './dto/dashboard-summary.response';

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async dashboardSummary(user: AuthenticatedUser, period: DashboardPeriod = 'month'): Promise<DashboardSummaryResponse> {
    const now = new Date();
    const scope = buildFacilityScopeWhere(user);
    const windows = dashboardWindows(now, period);
    // All cards, charts and alerts read the same database snapshot.
    const data = await this.prisma.$transaction(tx => queryDashboard(tx, scope, now, windows), {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 15000,
    });
    const { completed, total } = data.completion;
    return {
      generatedAt: now.toISOString(), actions: data.actions,
      kpis: {
        totalFacilities: data.riskDistribution.reduce((sum, row) => sum + row.count, 0),
        highRiskFacilities: data.riskDistribution.find(row => row.level === 'HIGH').count,
        openViolations: data.openViolations,
        overdueViolations: data.overdueViolations,
        inspectionCompletion: {
          period, from: windows.from.toISOString(), to: windows.to.toISOString(),
          completed, total, rate: completionRate(completed, total),
        },
      },
      charts: {
        riskDistribution: data.riskDistribution, topHighRiskDistricts: data.topHighRiskDistricts,
        monthlyTrend: data.monthlyTrend, violationSeverity: data.violationSeverity,
      },
      alerts: { highRiskFacilities: data.highRiskFacilities, expiringEquipments: data.expiringEquipments },
      scope: { role: user.role, districts: Object.keys(scope).length ? parseAreaCodes(user.areaCode) : 'ALL' },
    };
  }
}
