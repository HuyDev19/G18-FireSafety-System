import { apiClient } from '../../services/apiClient';
import { parseEquipmentComplianceResponse } from './equipmentCompliance.parser';
import { EquipmentApiError, normalizeEquipmentError, parseEquipment } from './equipments.api';
import type { EquipmentCompliance } from './equipments.types';

const uuidPattern = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

export async function getEquipmentComplianceByFacility(
  facilityId: string,
  signal?: AbortSignal,
): Promise<EquipmentCompliance> {
  if (!uuidPattern.test(facilityId)) throw new EquipmentApiError('BAD_REQUEST');
  try {
    if (signal?.aborted) throw new EquipmentApiError('CANCELED');
    const response: unknown = await apiClient.get<unknown, unknown>(
      `/facilities/${encodeURIComponent(facilityId)}/equipments/compliance`,
      { signal },
    );
    if (signal?.aborted) throw new EquipmentApiError('CANCELED');
    return parseEquipmentComplianceResponse(response, facilityId, (value) => parseEquipment(value));
  } catch (error: unknown) {
    throw signal?.aborted ? new EquipmentApiError('CANCELED') : normalizeEquipmentError(error);
  }
}
