import { LEGACY_CRITERIA, type CriterionCode } from './constants';
import type { Criterion, Inspection } from './pc03.api';

// G18-11A returns UUIDs and content, but no TC code. These labels also identify pre-API local drafts.
const legacyCodes = new Map<string, CriterionCode>(LEGACY_CRITERIA.map(([code, text]) => [text, code]));
export const criterionCode = (criterion: Criterion) => legacyCodes.get(criterion.content);

export function groupCriteria(criteria: Criterion[]) {
  const groups = new Map<string, Criterion[]>();
  for (const criterion of [...criteria].sort((a, b) =>
    (criterionCode(a) ?? '~').localeCompare(criterionCode(b) ?? '~'))) {
    const group = groups.get(criterion.groupName) ?? [];
    group.push(criterion);
    groups.set(criterion.groupName, group);
  }
  return [...groups];
}

export function reportCriteria(criteria: Criterion[], report: Inspection | null) {
  // Submitted answers may reference a criterion that has since been deactivated.
  const known = new Map(criteria.map(c => [c.id, c]));
  for (const item of report?.items ?? []) known.set(item.criteriaId, item.criteria);
  return [...known.values()];
}
