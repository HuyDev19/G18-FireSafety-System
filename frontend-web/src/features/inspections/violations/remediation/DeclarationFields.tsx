import { field } from '../Controls';
import { ExtraFieldsBlock } from './ExtraFieldsBlock';
import { FieldFrame } from './FieldFrame';
import { GroupPicker } from './GroupPicker';
import { COMMON_FIELDS } from './remediation.config';
import type { RemediationFieldConfig } from './remediation.config';
import { getExtraBlock } from './remediation.fields';
import { effectiveGroup } from './remediation.groups';
import { localDay } from './remediationTypes';
import type { Declaration } from './remediationTypes';
import type { FieldErrors, RemediableViolation } from './remediationValidation';

export function DeclarationFields({
  data,
  violation,
  errors,
  disabled = false,
  change,
}: {
  data: Declaration;
  violation: RemediableViolation;
  errors: FieldErrors;
  disabled?: boolean;
  change: (next: Declaration) => void;
}) {
  const group = effectiveGroup(data.group, violation);
  const extraBlock = getExtraBlock(group);

  function renderField(cfg: RemediationFieldConfig) {
    return (
      <FieldFrame key={cfg.key} label={cfg.label} required={cfg.required} fullWidth={cfg.fullWidth} error={errors[cfg.key]}>
        {(a11y) => {
          const shared = {
            ...a11y,
            className: field,
            disabled,
            required: cfg.required,
            value: data[cfg.key],
            onChange: (e: { target: { value: string } }) => change({ ...data, [cfg.key]: e.target.value }),
          };
          if (cfg.type === 'textarea') {
            return <textarea {...shared} rows={cfg.rows ?? 3} minLength={cfg.minLength} maxLength={cfg.maxLength} placeholder={cfg.placeholder} />;
          }
          if (cfg.type === 'date') {
            return <input {...shared} type="date" min={localDay(new Date(violation.createdAt))} max={localDay(new Date())} />;
          }
          return <input {...shared} type="text" maxLength={cfg.maxLength} placeholder={cfg.placeholder} />;
        }}
      </FieldFrame>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 text-sm md:grid-cols-2">
      <GroupPicker violation={violation} group={group} disabled={disabled}
        change={next => change({ ...data, group: next, details: {} })} />
      {COMMON_FIELDS.map(renderField)}
      {extraBlock && (
        <ExtraFieldsBlock block={extraBlock} details={data.details} errors={errors} disabled={disabled}
          change={(key, value) => change({ ...data, details: { ...data.details, [key]: value } })} />
      )}
      <div className="border-t border-slate-200 pt-3 md:col-span-2">
        <label className="flex items-start gap-2 text-slate-800">
          <input
            type="checkbox"
            checked={data.confirmed}
            disabled={disabled}
            aria-invalid={Boolean(errors.confirmed)}
            onChange={(e) => change({ ...data, confirmed: e.target.checked })}
            className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 text-[#0d3b6e]"
          />
          <span>Tôi xác nhận thông tin và hình ảnh là đúng sự thật</span>
        </label>
        {errors.confirmed && <p className="mt-1 text-xs font-medium text-red-800">{errors.confirmed}</p>}
      </div>
    </div>
  );
}
