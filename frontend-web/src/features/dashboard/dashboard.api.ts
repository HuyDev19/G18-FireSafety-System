import { apiClient } from '../../services/apiClient';
import type { ApiResponse } from '../../types/pccc.types';
import type { DashboardPeriod, DashboardSummary } from './dashboard.types';

export async function getDashboardSummary(period: DashboardPeriod, signal: AbortSignal) {
  const response = await apiClient.get<unknown, ApiResponse<DashboardSummary>>(
    '/reports/dashboard-summary', { params: { period }, signal },
  );
  if (!response.success || !response.data) throw new Error('Thiếu dữ liệu tổng quan.');
  return response.data;
}
