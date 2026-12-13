import { useId } from 'react';
import { EQUIPMENT_CONDITIONS } from './equipments.types';
import type {
  EquipmentCondition,
  EquipmentFieldErrors,
} from './equipments.types';
import { EquipmentFacilityFilter } from './EquipmentFacilityFilter';
import { EquipmentDateInput } from './EquipmentDateInput';
import { Role2Select } from './Role2Select';
import type { Role2SelectOption } from './role2Select.helpers';

export interface EquipmentFacilityChoice {
  id: string;
  code: string;
  name: string;
}

export interface EquipmentFormValues {
  facility: EquipmentFacilityChoice | null;
  categoryCode: string;
  name: string;
  brandModel: string;
  serialNo: string;
  quantity: string;
  locationNote: string;
  installedAt: string;
  lastInspectedAt: string;
  expiresAt: string;
  condition: EquipmentCondition;
  qrCode: string;
}

interface EquipmentMutationFieldsProps {
  mode: 'create' | 'edit';
  values: EquipmentFormValues;
  errors: EquipmentFieldErrors;
  fixedFacility?: EquipmentFacilityChoice;
  disabled: boolean;
  onChange: <Key extends keyof EquipmentFormValues>(key: Key, value: EquipmentFormValues[Key]) => void;
  onDateDraftValidityChange: (field: 'installedAt' | 'lastInspectedAt' | 'expiresAt', invalid: boolean) => void;
}

const conditionLabels: Record<EquipmentCondition, string> = {
  GOOD: 'Tốt',
  NEEDS_REPAIR: 'Cần sửa chữa',
  NEEDS_MAINTENANCE: 'Cần bảo trì',
  BROKEN: 'Hư hỏng',
  EXPIRED: 'Đã hết hạn',
};
const conditionSelectOptions: Role2SelectOption[] = EQUIPMENT_CONDITIONS.map((condition) => ({
  value: condition,
  label: conditionLabels[condition],
}));

function ErrorText({ id, message }: { id: string; message?: string }) {
  return message ? <span id={id} className="equipment-field-error">{message}</span> : null;
}

export function EquipmentMutationFields({
  mode,
  values,
  errors,
  fixedFacility,
  disabled,
  onChange,
  onDateDraftValidityChange,
}: EquipmentMutationFieldsProps) {
  const id = useId();
  const fieldId = (field: string) => `${id}-${field}`;
  const describedBy = (field: keyof EquipmentFieldErrors) =>
    errors[field] ? `${fieldId(field)}-error` : undefined;

  return (
    <fieldset className="equipment-dialog-fieldset" disabled={disabled}>
      <legend className="equipments-sr-only">Thông tin thiết bị</legend>
      {mode === 'create' && (
        <div className="equipment-dialog-field equipment-dialog-field-full">
          {fixedFacility ? (
            <>
              <label htmlFor={fieldId('facilityId')}>Cơ sở kinh doanh</label>
              <Role2Select id={fieldId('facilityId')} label="Cơ sở kinh doanh" value={fixedFacility.id}
                options={[{ value: fixedFacility.id, label: `${fixedFacility.name}${fixedFacility.code ? ` · ${fixedFacility.code}` : ''}` }]}
                onChange={() => undefined} disabled />
            </>
          ) : (
            <EquipmentFacilityFilter value={values.facility} onChange={(value) => onChange('facility', value)}
              required invalid={!!errors.facilityId} describedBy={`${fieldId('facilityId')}-error`} />
          )}
          <ErrorText id={`${fieldId('facilityId')}-error`} message={errors.facilityId} />
        </div>
      )}
      <div className="equipment-dialog-field">
        <label htmlFor={fieldId('categoryCode')}>Mã nhóm thiết bị <span aria-hidden="true">*</span></label>
        <input id={fieldId('categoryCode')} data-dialog-autofocus name="categoryCode" autoComplete="off"
          value={values.categoryCode} onChange={(event) => onChange('categoryCode', event.target.value)}
          aria-invalid={!!errors.categoryCode} aria-describedby={describedBy('categoryCode')} required />
        <ErrorText id={`${fieldId('categoryCode')}-error`} message={errors.categoryCode} />
      </div>
      <div className="equipment-dialog-field">
        <label htmlFor={fieldId('name')}>Tên thiết bị <span aria-hidden="true">*</span></label>
        <input id={fieldId('name')} name="name" value={values.name}
          onChange={(event) => onChange('name', event.target.value)}
          aria-invalid={!!errors.name} aria-describedby={describedBy('name')} required />
        <ErrorText id={`${fieldId('name')}-error`} message={errors.name} />
      </div>
      <div className="equipment-dialog-field">
        <label htmlFor={fieldId('brandModel')}>Hãng / model</label>
        <input id={fieldId('brandModel')} name="brandModel" value={values.brandModel}
          onChange={(event) => onChange('brandModel', event.target.value)} />
      </div>
      <div className="equipment-dialog-field">
        <label htmlFor={fieldId('serialNo')}>Số sê-ri</label>
        <input id={fieldId('serialNo')} name="serialNo" value={values.serialNo}
          onChange={(event) => onChange('serialNo', event.target.value)} />
      </div>
      <div className="equipment-dialog-field">
        <label htmlFor={fieldId('quantity')}>Số lượng</label>
        <input id={fieldId('quantity')} name="quantity" type="number" min="1" step="1"
          value={values.quantity} onChange={(event) => onChange('quantity', event.target.value)}
          aria-invalid={!!errors.quantity} aria-describedby={describedBy('quantity')} />
        <ErrorText id={`${fieldId('quantity')}-error`} message={errors.quantity} />
      </div>
      <div className="equipment-dialog-field">
        <label htmlFor={fieldId('condition')}>Tình trạng thiết bị</label>
        <Role2Select id={fieldId('condition')} label="Tình trạng thiết bị" value={values.condition}
          options={conditionSelectOptions} onChange={(value) => onChange('condition', value as EquipmentCondition)}
          disabled={disabled} />
      </div>
      <div className="equipment-dialog-field equipment-dialog-field-full">
        <label htmlFor={fieldId('locationNote')}>Vị trí lắp đặt / ghi chú <span aria-hidden="true">*</span></label>
        <textarea id={fieldId('locationNote')} name="locationNote" value={values.locationNote}
          onChange={(event) => onChange('locationNote', event.target.value)}
          aria-invalid={!!errors.locationNote} aria-describedby={describedBy('locationNote')} required />
        <ErrorText id={`${fieldId('locationNote')}-error`} message={errors.locationNote} />
      </div>
      <div className="equipment-dialog-field">
        <label htmlFor={fieldId('installedAt')}>Ngày lắp đặt</label>
        <EquipmentDateInput id={fieldId('installedAt')} name="installedAt" label="Ngày lắp đặt" value={values.installedAt}
          onChange={(value) => onChange('installedAt', value)}
          onDraftValidityChange={(invalid) => onDateDraftValidityChange('installedAt', invalid)}
          errorMessage={errors.installedAt}
          invalid={!!errors.installedAt} describedBy={describedBy('installedAt')} />
      </div>
      <div className="equipment-dialog-field">
        <label htmlFor={fieldId('lastInspectedAt')}>Ngày kiểm định gần nhất</label>
        <EquipmentDateInput id={fieldId('lastInspectedAt')} name="lastInspectedAt" label="Ngày kiểm định gần nhất" value={values.lastInspectedAt}
          onChange={(value) => onChange('lastInspectedAt', value)}
          onDraftValidityChange={(invalid) => onDateDraftValidityChange('lastInspectedAt', invalid)}
          errorMessage={errors.lastInspectedAt}
          invalid={!!errors.lastInspectedAt} describedBy={describedBy('lastInspectedAt')} />
      </div>
      <div className="equipment-dialog-field">
        <label htmlFor={fieldId('expiresAt')}>Hạn kiểm định / bảo dưỡng <span aria-hidden="true">*</span></label>
        <EquipmentDateInput id={fieldId('expiresAt')} name="expiresAt" label="Hạn kiểm định / bảo dưỡng" value={values.expiresAt}
          onChange={(value) => onChange('expiresAt', value)}
          onDraftValidityChange={(invalid) => onDateDraftValidityChange('expiresAt', invalid)}
          errorMessage={errors.expiresAt}
          invalid={!!errors.expiresAt} describedBy={describedBy('expiresAt')} required />
      </div>
      <div className="equipment-dialog-field">
        <label htmlFor={fieldId('qrCode')}>Mã QR</label>
        <input id={fieldId('qrCode')} name="qrCode" value={values.qrCode}
          onChange={(event) => onChange('qrCode', event.target.value)} />
      </div>
    </fieldset>
  );
}
