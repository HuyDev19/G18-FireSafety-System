import axios from 'axios';
import { apiClient } from '../../services/apiClient';
import { useAuthStore } from '../../stores/useAuthStore';
import { EquipmentApiError, normalizeEquipmentError, parseEquipment } from './equipments.api';
import type {
  CreateEquipmentInput,
  EquipmentDeleteResult,
  EquipmentFieldErrors,
  EquipmentFormField,
  EquipmentMutationResult,
  EquipmentRiskUpdate,
  UpdateEquipmentInput,
} from './equipments.types';

const uuidPattern = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const fieldAliases: Record<EquipmentFormField, string[]> = {
  facilityId: ['facilityId'],
  categoryCode: ['categoryCode', 'mã loại thiết bị'],
  name: ['name', 'tên thiết bị'],
  brandModel: ['brandModel'],
  serialNo: ['serialNo'],
  quantity: ['quantity', 'số lượng'],
  locationNote: ['locationNote', 'vị trí lắp đặt'],
  installedAt: ['installedAt'],
  lastInspectedAt: ['lastInspectedAt'],
  expiresAt: ['expiresAt', 'hạn kiểm định'],
  condition: ['condition'],
  qrCode: ['qrCode'],
};

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new EquipmentApiError('MALFORMED_RESPONSE');
  }
  return value as Record<string, unknown>;
}

function unwrap(value: unknown): Record<string, unknown> {
  const envelope = record(value);
  if (envelope.success === false) throw new EquipmentApiError('API_ERROR');
  if (envelope.success !== true || typeof envelope.message !== 'string'
    || !Object.prototype.hasOwnProperty.call(envelope, 'data')) {
    throw new EquipmentApiError('MALFORMED_RESPONSE');
  }
  return record(envelope.data);
}

function riskUpdate(value: unknown): EquipmentRiskUpdate {
  const item = record(value);
  const riskLevel = item.riskLevel;
  const riskScore = item.riskScore;
  if ((riskLevel !== 'LOW' && riskLevel !== 'MEDIUM' && riskLevel !== 'HIGH')
    || typeof riskScore !== 'number' || !Number.isSafeInteger(riskScore) || riskScore < 0 || riskScore > 100
    || typeof item.overriddenPreserved !== 'boolean') {
    throw new EquipmentApiError('MALFORMED_RESPONSE');
  }
  return { riskLevel, riskScore, overriddenPreserved: item.overriddenPreserved };
}

function parseMutation(value: unknown): EquipmentMutationResult {
  const data = unwrap(value);
  return {
    equipment: parseEquipment(data),
    ...(data.facilityRiskUpdate === undefined ? {} : { riskUpdate: riskUpdate(data.facilityRiskUpdate) }),
  };
}

function parseDelete(value: unknown): EquipmentDeleteResult {
  const data = unwrap(value);
  if (typeof data.message !== 'string' || !data.message.trim()
    || typeof data.id !== 'string' || !uuidPattern.test(data.id)
    || typeof data.facilityId !== 'string' || !uuidPattern.test(data.facilityId)) {
    throw new EquipmentApiError('MALFORMED_RESPONSE');
  }
  return {
    id: data.id,
    facilityId: data.facilityId,
    riskUpdate: riskUpdate(data.facilityRiskUpdate),
  };
}

function fieldErrors(value: unknown): EquipmentFieldErrors {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  const envelope = value as Record<string, unknown>;
  const rawMessages = envelope.message;
  const messages = typeof rawMessages === 'string'
    ? [rawMessages]
    : Array.isArray(rawMessages)
      ? rawMessages.filter((message): message is string => typeof message === 'string')
      : [];
  const result: EquipmentFieldErrors = {};
  for (const message of messages) {
    const normalized = message.toLocaleLowerCase('vi');
    const field = (Object.keys(fieldAliases) as EquipmentFormField[])
      .find((key) => fieldAliases[key].some((alias) => normalized.includes(alias.toLocaleLowerCase('vi'))));
    if (field) result[field] = message;
  }
  return result;
}

function normalizeMutationError(error: unknown): EquipmentApiError {
  const normalized = normalizeEquipmentError(error);
  if (!axios.isAxiosError(error) || !error.response) return normalized;
  return new EquipmentApiError(normalized.code, normalized.status, fieldErrors(error.response.data));
}

export async function getEquipmentById(id: string, signal?: AbortSignal): Promise<ReturnType<typeof parseEquipment>> {
  if (!uuidPattern.test(id)) throw new EquipmentApiError('BAD_REQUEST');
  try {
    if (signal?.aborted) throw new EquipmentApiError('CANCELED');
    const response: unknown = await apiClient.get<unknown, unknown>(`/equipments/${encodeURIComponent(id)}`, { signal });
    if (signal?.aborted) throw new EquipmentApiError('CANCELED');
    return parseEquipment(unwrap(response));
  } catch (error: unknown) {
    throw signal?.aborted ? new EquipmentApiError('CANCELED') : normalizeEquipmentError(error);
  }
}

interface MutationSession {
  userId: string;
  token: string;
}

function captureSession(): MutationSession {
  const { user, token } = useAuthStore.getState();
  if (!user || !token) throw new EquipmentApiError('UNAUTHORIZED');
  if (user.role !== 'ADMIN' && user.role !== 'INSPECTOR') throw new EquipmentApiError('FORBIDDEN');
  return { userId: user.id, token };
}

function ensureSameSession(session: MutationSession) {
  const current = useAuthStore.getState();
  if (current.user?.id !== session.userId || current.token !== session.token) {
    throw new EquipmentApiError('SESSION_CHANGED');
  }
}

async function mutate<T>(send: (signal: AbortSignal) => Promise<unknown>, parse: (value: unknown) => T): Promise<T> {
  const session = captureSession();
  const controller = new AbortController();
  const unsubscribe = useAuthStore.subscribe((current) => {
    if (current.user?.id !== session.userId || current.token !== session.token) controller.abort();
  });
  try {
    ensureSameSession(session);
    const response = await send(controller.signal);
    ensureSameSession(session);
    return parse(response);
  } catch (error: unknown) {
    if (useAuthStore.getState().user?.id !== session.userId || useAuthStore.getState().token !== session.token) {
      throw new EquipmentApiError('SESSION_CHANGED');
    }
    throw normalizeMutationError(error);
  } finally {
    unsubscribe();
  }
}

export function isEquipmentRequestUncertain(error: unknown): boolean {
  return error instanceof EquipmentApiError
    && ['NETWORK_ERROR', 'TIMEOUT', 'SERVER_ERROR', 'UNKNOWN', 'SESSION_CHANGED', 'MALFORMED_RESPONSE', 'API_ERROR'].includes(error.code);
}

export function createEquipment(input: CreateEquipmentInput): Promise<EquipmentMutationResult> {
  return mutate((signal) => apiClient.post<unknown, unknown>('/equipments', input, { signal }), parseMutation);
}

export function updateEquipment(id: string, input: UpdateEquipmentInput): Promise<EquipmentMutationResult> {
  if (!uuidPattern.test(id)) return Promise.reject(new EquipmentApiError('BAD_REQUEST'));
  return mutate((signal) => apiClient.patch<unknown, unknown>(`/equipments/${encodeURIComponent(id)}`, input, { signal }), parseMutation);
}

export function deleteEquipment(id: string): Promise<EquipmentDeleteResult> {
  if (!uuidPattern.test(id)) return Promise.reject(new EquipmentApiError('BAD_REQUEST'));
  return mutate((signal) => apiClient.delete<unknown, unknown>(`/equipments/${encodeURIComponent(id)}`, { signal }), parseDelete);
}
