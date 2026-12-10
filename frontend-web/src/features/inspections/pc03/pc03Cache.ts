import { migrateCriteriaIds, parseDraft, readLocal, type Draft } from './draft';
import type { InspectionContext } from './pc03.api';

export type CachedInspection = { context: InspectionContext; pending: Draft | null };

export function readCache(key: string): CachedInspection | null {
  const value = readLocal(key) as CachedInspection | null;
  if (!value?.context?.schedule?.facility || !Array.isArray(value.context.criteria)) return null;
  return { context: value.context, pending: value.pending ? parseDraft(value.pending) : null };
}

export function storeCache(key: string, context: InspectionContext, pending: Draft | null) {
  try {
    localStorage.setItem(key, JSON.stringify({ context, pending }));
    return true;
  } catch {
    return false;
  }
}

export function legacyDraft(scheduleId: string, context: InspectionContext) {
  const draft = parseDraft(readLocal('pccc:inspection-draft:' + scheduleId));
  return draft.updatedAt ? migrateCriteriaIds(draft, context.criteria) : null;
}
