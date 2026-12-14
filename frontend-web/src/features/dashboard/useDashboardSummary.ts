import { useEffect, useState } from 'react';
import { getDashboardSummary } from './dashboard.api';
import type { DashboardPeriod, DashboardSummary } from './dashboard.types';

type Result =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; data: DashboardSummary };

export function useDashboardSummary(period: DashboardPeriod) {
  const [attempt, setAttempt] = useState(0);
  const [response, setResponse] = useState<{ period: DashboardPeriod; attempt: number; result: Result }>();
  useEffect(() => {
    const controller = new AbortController();
    const publish = (result: Result) => {
      if (!controller.signal.aborted) setResponse({ period, attempt, result });
    };
    getDashboardSummary(period, controller.signal).then(
      data => publish({ status: 'ready', data }),
      () => publish({ status: 'error' }),
    );
    return () => controller.abort();
  }, [period, attempt]);

  const result: Result = response?.period === period && response.attempt === attempt
    ? response.result : { status: 'loading' };
  return { result, retry: () => setAttempt(value => value + 1) };
}
