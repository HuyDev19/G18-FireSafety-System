import { CHECKLIST_NOTE_EXAMPLES, DETAIL_CARD, FIELD_INPUT, FIELD_LABEL, RESULTS } from './constants';
import { criterionCode, groupCriteria } from './checklist';
import { EMPTY_ITEM, type Draft, type Item } from './draft';
import { InputExample } from './FormFields';
import type { Criterion } from './pc03.api';

export function InspectionChecklist({ criteria, items, update }: {
  criteria: Criterion[]; items: Draft['items']; update: (id: string, change: Partial<Item>) => void;
}) {
  const answered = criteria.filter(c => items[c.id]?.result).length;
  return <>
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="text-lg font-semibold">Checklist {criteria.length} tiêu chí</h2>
      <span>{answered}/{criteria.length} đã đánh giá</span>
    </div>
    {groupCriteria(criteria).map(([group, rows]) =>
      <section key={group} className={DETAIL_CARD}>
        <h3 className="font-semibold">{group}</h3>
        {rows.map(c => {
          const code = criterionCode(c);
          const item = items[c.id] ?? EMPTY_ITEM;
          return <fieldset key={c.id} className="min-w-0 border-t border-slate-200 pt-3">
            <legend className={FIELD_LABEL + ' max-w-full break-words'}>{code && code + ' · '}{c.content}{c.isMandatory && ' (bắt buộc)'}</legend>
            <div className="grid grid-cols-3 gap-2">
              {RESULTS.map(({ value, label, selected }, index) =>
                <button key={value} id={index === 0 ? 'pc03-criterion-' + c.id : undefined} type="button" aria-pressed={item.result === value}
                  className={'min-w-0 rounded-lg border px-1 py-3 text-base font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 sm:px-3 ' + (item.result === value ? selected : 'border-slate-300 bg-white')}
                  onClick={() => update(c.id, { result: item.result === value ? null : value })}>{label}</button>)}
            </div>
            <textarea className={FIELD_INPUT} rows={3} maxLength={1000} value={item.note}
              aria-label={'Ghi chú cho tiêu chí ' + (code ?? c.content)}
              onChange={event => update(c.id, { note: event.target.value })}
              placeholder={item.result === 'FAIL' ? 'Ghi rõ vị trí và lỗi phát hiện' : 'Ghi chú (nếu có)'} />
            {code && <InputExample id={'note-' + c.id}>{CHECKLIST_NOTE_EXAMPLES[code]}</InputExample>}
          </fieldset>;
        })}
      </section>)}
  </>;
}
