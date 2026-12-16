import { apiClient } from '../../../services/apiClient';
import { envelope, isFacility, isLevel, isScore, malformed, member, parsePage, record, timestamp } from './violations.api';
import { incidentLabels } from './violations.types';
import type { Incident, IncidentInput, RiskChange } from './violations.types';

function isIncident(v: unknown): v is Incident {
  return record(v) && typeof v.id === 'string' && isFacility(v.facility) && member(v.incidentType, incidentLabels)
    && timestamp(v.occurredAt) && typeof v.description === 'string'
    && typeof v.casualties === 'number' && Number.isInteger(v.casualties) && v.casualties >= 0
    && typeof v.damageEstimate === 'number' && Number.isFinite(v.damageEstimate) && v.damageEstimate >= 0;
}
export async function getIncidents(page: number, type: string, from: string, to: string, signal: AbortSignal) {
  const params = { page, incidentType: type || undefined,
    fromDate: from ? new Date(from + 'T00:00:00').toISOString() : undefined,
    toDate: to ? new Date(to + 'T23:59:59.999').toISOString() : undefined };
  return parsePage(await apiClient.get<unknown, unknown>('/incidents', { params, signal }), isIncident);
}
export async function createIncident(input: IncidentInput): Promise<RiskChange | null> {
  const { data } = envelope(await apiClient.post<unknown, unknown>('/incidents', input));
  if (!record(data) || !isIncident(data.incident)) return malformed();
  const risk = data.risk;
  if (risk === null) return null;
  if (!record(risk) || !isScore(risk.scoreBefore) || !isScore(risk.scoreAfter)
    || !isLevel(risk.levelBefore) || !isLevel(risk.levelAfter)) return malformed();
  return { scoreBefore: risk.scoreBefore, scoreAfter: risk.scoreAfter, riskLevel: risk.levelAfter, overriddenPreserved: false };
}
