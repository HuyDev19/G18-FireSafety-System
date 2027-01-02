import { apiClient } from '../../services/apiClient';
import { isFacility, member, parsePage, record, timestamp } from '../inspections/violations/violations.api';
import { incidentLabels, type Incident } from '../inspections/violations/violations.types';

export { incidentLabels };
export type FacilityIncident = Incident & { facilityId: string; cause: string | null; handling: string | null };
/** The Backend applies area scope. Also reject records belonging to a different requested facility. */
export async function getFacilityIncidents(facilityId: string, page: number, signal: AbortSignal) {
  const response = await apiClient.get<unknown, unknown>('/incidents', { params: { facilityId, page, limit: 20 }, signal });
  const result = parsePage(response, (value): value is FacilityIncident => record(value)
    && typeof value.id === 'string' && value.facilityId === facilityId
    && isFacility(value.facility) && value.facility.id === facilityId
    && member(value.incidentType, incidentLabels) && timestamp(value.occurredAt)
    && typeof value.description === 'string'
    && (value.cause === null || typeof value.cause === 'string')
    && (value.handling === null || typeof value.handling === 'string')
    && typeof value.casualties === 'number' && Number.isSafeInteger(value.casualties) && value.casualties >= 0
    && typeof value.damageEstimate === 'number' && Number.isFinite(value.damageEstimate) && value.damageEstimate >= 0);
  if (result.meta.page !== page || result.meta.limit !== 20
    || new Set(result.data.map(item => item.id)).size !== result.data.length) throw new Error('Dữ liệu sự cố không hợp lệ.');
  // Retain only presentation fields; storage image URLs are deliberately not consumed here.
  return { meta: result.meta, data: result.data.map(item => ({ id: item.id, facilityId: item.facilityId,
    incidentType: item.incidentType, occurredAt: item.occurredAt, description: item.description,
    casualties: item.casualties, damageEstimate: item.damageEstimate, cause: item.cause, handling: item.handling })) };
}
