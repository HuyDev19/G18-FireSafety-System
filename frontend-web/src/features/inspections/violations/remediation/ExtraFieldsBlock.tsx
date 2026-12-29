import { field as inputClass } from '../Controls';
import { FieldFrame } from './FieldFrame';
import type { ControlA11y } from './FieldFrame';
import type { ExtraField, ExtraRemediationBlock } from './remediation.fields';
import { localDay } from './remediationTypes';
import { detailKey } from './remediationValidation';
import type { FieldErrors } from './remediationValidation';

/** Vẽ khối riêng của mọi nhóm từ cấu hình; thêm hoặc sửa trường chỉ cần đổi remediation.fields.ts. */
export function ExtraFieldsBlock({ block, details, errors, disabled, change }: {
  block: ExtraRemediationBlock;
  details: Record<string, string>;
  errors: FieldErrors;
  disabled: boolean;
  change: (key: string, value: string) => void;
}) {
  const today = localDay(new Date());

  function control(field: ExtraField, a11y: ControlA11y) {
    const shared = {
      ...a11y,
      className: inputClass,
      disabled,
      required: field.required,
      value: details[field.key] ?? '',
      onChange: (e: { target: { value: string } }) => change(field.key, e.target.value),
    };
    switch (field.type) {
      case 'select':
        return (
          <select {...shared}>
            <option value="">Chọn…</option>
            {field.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        );
      case 'number':
        return (
          <input {...shared} type="number" inputMode={field.integer ? 'numeric' : 'decimal'}
            min={field.min} max={field.max} step={field.integer ? 1 : 0.1} />
        );
      case 'date':
        return (
          <input {...shared} type="date"
            min={field.rule === 'FUTURE' ? today : undefined} max={field.rule === 'PAST' ? today : undefined} />
        );
      case 'text':
        return <input {...shared} type="text" maxLength={field.maxLength} placeholder={field.placeholder} />;
    }
  }

  return (
    <fieldset className="min-w-0 border-t border-slate-200 pt-4 md:col-span-2">
      <legend className="sr-only">{block.title}</legend>
      <p aria-hidden="true" className="mb-3 font-semibold text-slate-900">{block.title}</p>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {block.fields.map(field => (
          <FieldFrame key={field.key} label={field.label} required={field.required} hint={field.hint}
            fullWidth={field.fullWidth} error={errors[detailKey(field.key)]}>
            {a11y => control(field, a11y)}
          </FieldFrame>
        ))}
      </div>
    </fieldset>
  );
}
