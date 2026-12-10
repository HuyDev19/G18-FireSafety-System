import { useId } from 'react';
import { EQUIPMENT_CONDITIONS } from './equipments.types';
import type {
  Equipment,
  EquipmentCondition,
  EquipmentFieldErrors,
} from './equipments.types';
import { EquipmentFacilityFilter } from './EquipmentFacilityFilter';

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
  equipment?: Equipment;
  fixedFacility?: EquipmentFacilityChoice;
  disabled: boolean;
  onChange: <Key extends keyof EquipmentFormValues>(key: Key, value: EquipmentFormValues[Key]) => void;
}

const conditionLabels: Record<EquipmentCondition, string> = {
  GOOD: 'Tốt',
  NEEDS_REPAIR: 'Cần sửa chữa',
  NEEDS_MAINTENANCE: 'Cần bảo trì',
  BROKEN: 'Hư hỏng',
  EXPIRED: 'Đã hết hạn',
};

function ErrorText({ id, message }: { id: string; message?: string }) {
  return message ? <span id={id} className="equipment-field-error">{message}</span> : null;
}

export function EquipmentMutationFields({
  mode,
  values,
  errors,
  equipment,
  fixedFacility,
  disabled,
  onChange,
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
              <select id={fieldId('facilityId')} value={fixedFacility.id} disabled>
                <option value={fixedFacility.id}>
                  {fixedFacility.name}{fixedFacility.code ? ` · ${fixedFacility.code}` : ''}
                </option>
              </select>
            </>
          ) : (
            <EquipmentFacilityFilter value={values.facility} onChange={(value) => onChange('facility', value)} />
          )}
          <ErrorText id={`${fieldId('facilityId')}-error`} message={errors.facilityId} />
        </div>
      )}
      <div className="equipment-dialog-field">
        <label htmlFor={fieldId('categoryCode')}>Mã nhóm thiết bị <span aria-hidden="true">*</span></label>
        <input id={fieldId('categoryCode')} data-dialog-autofocus name="categoryCode" autoComplete="off"
          value={values.categoryCode} onChange={(event) => onChange('categoryCode', event.target.value)}
          aria-invalid={!!errors.categoryCode} aria-describedby={describedBy('categoryCode')} required />
        <small>Backend chưa cung cấp danh mục chọn sẵn; nhập mã nhóm theo nghiệp vụ.</small>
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
        <small>Để trống khi thêm mới hoặc xóa giá trị đã lưu.</small>
      </div>
      <div className="equipment-dialog-field">
        <label htmlFor={fieldId('serialNo')}>Số sê-ri</label>
        <input id={fieldId('serialNo')} name="serialNo" value={values.serialNo}
          onChange={(event) => onChange('serialNo', event.target.value)} />
        <small>Để trống khi thêm mới hoặc xóa giá trị đã lưu.</small>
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
        <select id={fieldId('condition')} name="condition" value={values.condition}
          onChange={(event) => onChange('condition', event.target.value as EquipmentCondition)}>
          {EQUIPMENT_CONDITIONS.map((condition) => (
            <option key={condition} value={condition}>{conditionLabels[condition]}</option>
          ))}
        </select>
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
        <input id={fieldId('installedAt')} name="installedAt" type="date" value={values.installedAt}
          onChange={(event) => onChange('installedAt', event.target.value)}
          aria-invalid={!!errors.installedAt} aria-describedby={describedBy('installedAt')} />
        {mode === 'edit' && equipment?.installedAt && <small>API hiện không hỗ trợ xóa ngày đã lưu.</small>}
        <ErrorText id={`${fieldId('installedAt')}-error`} message={errors.installedAt} />
      </div>
      <div className="equipment-dialog-field">
        <label htmlFor={fieldId('lastInspectedAt')}>Ngày kiểm định gần nhất</label>
        <input id={fieldId('lastInspectedAt')} name="lastInspectedAt" type="date" value={values.lastInspectedAt}
          onChange={(event) => onChange('lastInspectedAt', event.target.value)}
          aria-invalid={!!errors.lastInspectedAt} aria-describedby={describedBy('lastInspectedAt')} />
        {mode === 'edit' && equipment?.lastInspectedAt && <small>API hiện không hỗ trợ xóa ngày đã lưu.</small>}
        <ErrorText id={`${fieldId('lastInspectedAt')}-error`} message={errors.lastInspectedAt} />
      </div>
      <div className="equipment-dialog-field">
        <label htmlFor={fieldId('expiresAt')}>Hạn kiểm định / bảo dưỡng <span aria-hidden="true">*</span></label>
        <input id={fieldId('expiresAt')} name="expiresAt" type="date" value={values.expiresAt}
          onChange={(event) => onChange('expiresAt', event.target.value)}
          aria-invalid={!!errors.expiresAt} aria-describedby={describedBy('expiresAt')} required />
        <ErrorText id={`${fieldId('expiresAt')}-error`} message={errors.expiresAt} />
      </div>
      <div className="equipment-dialog-field">
        <label htmlFor={fieldId('qrCode')}>Mã QR</label>
        <input id={fieldId('qrCode')} name="qrCode" value={values.qrCode}
          onChange={(event) => onChange('qrCode', event.target.value)} />
        <small>Để trống khi thêm mới hoặc xóa giá trị đã lưu.</small>
      </div>
    </fieldset>
  );
}
