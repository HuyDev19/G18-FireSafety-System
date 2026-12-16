import { field } from '../Controls';
import type { Violation } from '../violations.types';
import { COMMON_FIELDS, getExtraBlock } from './remediation.config';
import type { RemediationFieldConfig } from './remediation.config';
import { localDay } from './remediationTypes';
import type { Declaration } from './remediationTypes';

export function DeclarationFields({
  data,
  createdAt,
  violation,
  disabled = false,
  change,
}: {
  data: Declaration;
  createdAt: string;
  violation: Pick<Violation, 'id' | 'description' | 'severity' | 'legalBasis'>;
  disabled?: boolean;
  change: (next: Declaration) => void;
}) {
  const extraBlock = getExtraBlock(violation);
  const minDate = localDay(new Date(createdAt));
  const maxDate = localDay(new Date());

  function update<K extends keyof Declaration>(key: K, value: Declaration[K]) {
    change({ ...data, [key]: value });
  }

  function renderField(cfg: RemediationFieldConfig) {
    const value = data[cfg.key];
    return (
      <label
        key={cfg.key}
        className={`block min-w-0 font-medium text-slate-800 ${cfg.fullWidth ? 'md:col-span-2' : ''}`}
      >
        <span>{cfg.label}</span>
        {cfg.type === 'textarea' ? (
          <textarea
            required={cfg.required}
            minLength={cfg.minLength}
            rows={cfg.rows ?? 3}
            disabled={disabled}
            placeholder={cfg.placeholder}
            className={field}
            value={value}
            onChange={(e) => update(cfg.key, e.target.value)}
          />
        ) : cfg.type === 'date' ? (
          <input
            type="date"
            required={cfg.required}
            min={minDate}
            max={maxDate}
            disabled={disabled}
            className={field}
            value={value}
            onChange={(e) => update(cfg.key, e.target.value)}
          />
        ) : (
          <input
            type="text"
            required={cfg.required}
            disabled={disabled}
            placeholder={cfg.placeholder}
            className={field}
            value={value}
            onChange={(e) => update(cfg.key, e.target.value)}
          />
        )}
      </label>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 text-sm md:grid-cols-2">
      {COMMON_FIELDS.map(renderField)}
      {extraBlock && (
        <div className="space-y-3 border-t border-slate-200 pt-3 md:col-span-2">
          <p className="font-semibold text-slate-900">{extraBlock.title}</p>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {extraBlock.fields.map(renderField)}
          </div>
        </div>
      )}
      <label className="flex items-start gap-2 pt-1 text-slate-800 md:col-span-2">
        <input
          type="checkbox"
          checked={data.confirmed}
          disabled={disabled}
          onChange={(e) => update('confirmed', e.target.checked)}
          className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 text-[#0d3b6e]"
        />
        <span>Tôi xác nhận thông tin và hình ảnh là đúng sự thật</span>
      </label>
    </div>
  );
}
