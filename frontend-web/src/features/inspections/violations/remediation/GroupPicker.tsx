import { useState } from 'react';
import { field } from '../Controls';
import { groupCodes, groupLabels, resolveViolationGroup } from './remediation.groups';
import type { GroupableViolation, RemediationGroupCode } from './remediation.groups';

/** Nhận diện được thì chỉ hiện nhãn và liên kết "Đổi loại"; chưa nhận diện được thì hiện hộp chọn. */
export function GroupPicker({ violation, group, disabled, change }: {
  violation: GroupableViolation;
  group: RemediationGroupCode;
  disabled: boolean;
  change: (group: RemediationGroupCode) => void;
}) {
  const { source } = resolveViolationGroup(violation);
  const [open, setOpen] = useState(source === 'NONE');

  if (!open) {
    return (
      <p className="flex flex-wrap items-center gap-x-2 text-slate-700 md:col-span-2">
        <span>Loại: <strong className="text-slate-900">{groupLabels[group]}</strong></span>
        {source !== 'CRITERIA' && (
          <button type="button" disabled={disabled} onClick={() => setOpen(true)}
            className="min-h-8 font-medium text-blue-800 underline underline-offset-2 disabled:opacity-50">
            Đổi loại
          </button>
        )}
      </p>
    );
  }
  return (
    <label className="block min-w-0 font-medium text-slate-800 md:col-span-2">
      Loại khắc phục
      <select className={`${field} md:max-w-md`} value={group} disabled={disabled}
        onChange={e => {
          const next = groupCodes.find(code => code === e.target.value);
          if (next) change(next);
        }}>
        {groupCodes.map(code => <option key={code} value={code}>{groupLabels[code]}</option>)}
      </select>
      <span className="mt-1 block text-xs font-normal text-slate-600">
        Chọn đúng loại để khai các thông tin cán bộ cần đối chiếu. Đổi loại sẽ xóa phần thông tin riêng đã nhập.
      </span>
    </label>
  );
}
