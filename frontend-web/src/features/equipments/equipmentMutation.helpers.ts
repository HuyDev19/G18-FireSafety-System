import type {
  CreateEquipmentInput,
  Equipment,
  EquipmentDeleteResult,
  EquipmentFieldErrors,
  EquipmentMutationResult,
  EquipmentMutationSuccess,
  EquipmentMutationFields,
  UpdateEquipmentInput,
} from './equipments.types';
import type { EquipmentFacilityChoice, EquipmentFormValues } from './EquipmentMutationFields';

export type DialogMode = 'create' | 'edit' | 'delete';
export type EquipmentMutationAttempt =
  | { mode: 'create'; input: CreateEquipmentInput }
  | { mode: 'edit'; equipmentId: string; facilityId: string; input: UpdateEquipmentInput }
  | { mode: 'delete'; equipmentId: string; facilityId: string };

export interface Reconciliation {
  phase: 'idle' | 'loading' | 'ready' | 'error';
  message?: string;
  equipment?: Equipment;
  matches: Equipment[];
  total?: number;
  canResubmit: boolean;
}

export const emptyReconciliation: Reconciliation = { phase: 'idle', matches: [], canResubmit: false };

export function dateInput(value: string | null | undefined) {
  return value ? value.slice(0, 10) : '';
}

export function dateToIso(value: string): string | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  if (year < 1 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.toISOString();
}

export function initialValues(
  mode: DialogMode,
  equipment?: Equipment,
  facility?: EquipmentFacilityChoice | null,
): EquipmentFormValues {
  return {
    facility: mode === 'create' ? facility ?? null : null,
    categoryCode: equipment?.categoryCode ?? '',
    name: equipment?.name ?? '',
    brandModel: equipment?.brandModel ?? '',
    serialNo: equipment?.serialNo ?? '',
    quantity: String(equipment?.quantity ?? 1),
    locationNote: equipment?.locationNote ?? '',
    installedAt: dateInput(equipment?.installedAt),
    lastInspectedAt: dateInput(equipment?.lastInspectedAt),
    expiresAt: dateInput(equipment?.expiresAt),
    condition: equipment?.condition ?? 'GOOD',
    qrCode: equipment?.qrCode ?? '',
  };
}

export function validate(
  values: EquipmentFormValues,
  mode: DialogMode,
  equipment?: Equipment,
): EquipmentFieldErrors {
  const errors: EquipmentFieldErrors = {};
  if (mode === 'create' && !values.facility) errors.facilityId = 'Vui lòng chọn cơ sở.';
  if (!values.categoryCode.trim()) errors.categoryCode = 'Vui lòng nhập mã nhóm thiết bị.';
  if (!values.name.trim()) errors.name = 'Vui lòng nhập tên thiết bị.';
  if (!values.locationNote.trim()) errors.locationNote = 'Vui lòng nhập vị trí lắp đặt hoặc ghi chú.';
  if (!Number.isSafeInteger(Number(values.quantity)) || Number(values.quantity) < 1) {
    errors.quantity = 'Số lượng phải là số nguyên từ 1 trở lên.';
  }
  if (!dateToIso(values.expiresAt)) errors.expiresAt = 'Vui lòng nhập hạn kiểm định hợp lệ.';
  if (values.installedAt && !dateToIso(values.installedAt)) errors.installedAt = 'Ngày lắp đặt không hợp lệ.';
  if (values.lastInspectedAt && !dateToIso(values.lastInspectedAt)) errors.lastInspectedAt = 'Ngày kiểm định không hợp lệ.';
  if (mode === 'edit' && equipment?.installedAt && !values.installedAt) {
    errors.installedAt = 'Backend không hỗ trợ xóa ngày lắp đặt đã lưu; hãy giữ nguyên hoặc nhập ngày mới.';
  }
  if (mode === 'edit' && equipment?.lastInspectedAt && !values.lastInspectedAt) {
    errors.lastInspectedAt = 'Backend không hỗ trợ xóa ngày kiểm định đã lưu; hãy giữ nguyên hoặc nhập ngày mới.';
  }
  return errors;
}

export function payloadFields(values: EquipmentFormValues): EquipmentMutationFields {
  const installedAt = dateToIso(values.installedAt);
  const lastInspectedAt = dateToIso(values.lastInspectedAt);
  return {
    categoryCode: values.categoryCode.trim(),
    name: values.name.trim(),
    brandModel: values.brandModel.trim() || null,
    serialNo: values.serialNo.trim() || null,
    quantity: Number(values.quantity),
    locationNote: values.locationNote.trim(),
    ...(installedAt ? { installedAt } : {}),
    ...(lastInspectedAt ? { lastInspectedAt } : {}),
    expiresAt: dateToIso(values.expiresAt) ?? '',
    condition: values.condition,
    qrCode: values.qrCode.trim() || null,
  };
}

export function matchesUpdate(equipment: Equipment, input: UpdateEquipmentInput): boolean {
  return equipment.categoryCode.toUpperCase() === input.categoryCode?.toUpperCase()
    && equipment.name === input.name
    && equipment.locationNote === input.locationNote
    && equipment.quantity === input.quantity
    && equipment.condition === input.condition
    && dateInput(equipment.expiresAt) === dateInput(input.expiresAt)
    && (!('brandModel' in input) || equipment.brandModel === input.brandModel)
    && (!('serialNo' in input) || equipment.serialNo === input.serialNo)
    && (!('qrCode' in input) || equipment.qrCode === input.qrCode)
    && (input.installedAt === undefined || dateInput(equipment.installedAt) === dateInput(input.installedAt))
    && (input.lastInspectedAt === undefined || dateInput(equipment.lastInspectedAt) === dateInput(input.lastInspectedAt));
}

export function isPossibleCreateMatch(equipment: Equipment, input: CreateEquipmentInput): boolean {
  return equipment.categoryCode.trim().toUpperCase() === input.categoryCode.trim().toUpperCase()
    && equipment.name.trim().toLocaleLowerCase('vi') === input.name.trim().toLocaleLowerCase('vi')
    && (input.serialNo
      ? equipment.serialNo?.trim() === input.serialNo.trim()
      : equipment.locationNote.trim().toLocaleLowerCase('vi') === input.locationNote.trim().toLocaleLowerCase('vi'));
}

export function successFromMutation(
  mode: 'create' | 'edit',
  result: EquipmentMutationResult,
): EquipmentMutationSuccess {
  return {
    action: mode === 'create' ? 'created' : 'updated',
    facilityId: result.equipment.facilityId,
    equipmentId: result.equipment.id,
    ...(result.riskUpdate ? { riskUpdate: result.riskUpdate } : {}),
  };
}

export function successFromDelete(result: EquipmentDeleteResult): EquipmentMutationSuccess {
  return {
    action: 'deleted',
    facilityId: result.facilityId,
    equipmentId: result.id,
    riskUpdate: result.riskUpdate,
  };
}
