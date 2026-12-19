import type { ViolationSeverity, ViolationStatus } from './facilityViolations.types';
import { violationSeverityLabels, violationStatusLabels } from './facilityViolations.presentation';

export function ViolationStatusBadge({ status }: { status: ViolationStatus }) {
  return <span className={'violation-badge violation-status-' + status.toLowerCase()}>{violationStatusLabels[status]}</span>;
}
export function ViolationSeverityBadge({ severity }: { severity: ViolationSeverity }) {
  return <span className={'violation-badge violation-severity-' + severity.toLowerCase()}>{violationSeverityLabels[severity]}</span>;
}
