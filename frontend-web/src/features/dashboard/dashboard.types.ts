export type DashboardPeriod = 'month' | 'quarter';
export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';

export interface DashboardSummary {
  generatedAt: string;
  actions: Record<
    'pendingInspectionApprovals' | 'pendingViolationAcceptance' | 'overdueSchedules' |
    'upcomingSchedules7d' | 'facilitiesOverdueInspection', { count: number }
  >;
  kpis: {
    totalFacilities: number;
    highRiskFacilities: number;
    openViolations: number;
    overdueViolations: number;
    inspectionCompletion: {
      period: DashboardPeriod; from: string; to: string;
      completed: number; total: number; rate: number | null;
    };
  };
  charts: {
    violationSeverity: { severity: 'MINOR' | 'MAJOR' | 'CRITICAL'; count: number }[];
    riskDistribution: { level: RiskLevel; count: number }[];
    topHighRiskDistricts: { district: string; highRiskCount: number }[];
    monthlyTrend: { month: string; scheduled: number; completed: number; violations: number }[];
  };
  alerts: {
    highRiskFacilities: { id: string; code: string; name: string; district: string; riskScore: number }[];
    expiringEquipments: {
      facilityId: string; facilityName: string; district: string; equipmentCount: number;
      earliestExpiresAt: string; sampleNames: string[];
    }[];
  };
  scope: { role: 'ADMIN' | 'LEADER' | 'INSPECTOR'; districts: string[] | 'ALL' };
}
