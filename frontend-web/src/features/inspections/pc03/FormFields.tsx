import { BUTTON, FIELD_INPUT, FIELD_LABEL, PERSON_EXAMPLES } from './constants';
import { emptyPerson, type Person } from './draft';

export function InputExample({ id, children }: { id: string; children: string }) {
  return (
    <span id={id} className="mt-1.5 block text-xs font-normal text-slate-500">
      Ví dụ: {children}
    </span>
  );
}

export function PersonFields({
  people,
  label,
  invalid,
  onChange,
}: {
  people: Person[];
  label: keyof typeof PERSON_EXAMPLES;
  invalid: ReadonlySet<string>;
  onChange: (people: Person[]) => void;
}) {
  function update(id: string, field: 'name' | 'title', value: string) {
    onChange(people.map((person) => person.id === id ? { ...person, [field]: value } : person));
  }

  const examples = PERSON_EXAMPLES[label];
  const group = label === 'thành viên đoàn' ? 'attendee' : 'representative';

  return (
    <div className="space-y-5">
      {people.map((person, index) => {
        const example = examples[index % examples.length];
        const nameId = `pc03-${group}-${person.id}-name`;
        const titleId = `pc03-${group}-${person.id}-title`;

        return (
          <div key={person.id} className="rounded-lg border border-slate-200 p-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="min-w-0">
                <label htmlFor={nameId} className={FIELD_LABEL}>
                  Họ tên {label} {index + 1}
                </label>
                <input
                  id={nameId}
                  className={FIELD_INPUT}
                  value={person.name}
                  aria-invalid={invalid.has(nameId) || undefined}
                  aria-describedby={`${nameId}-example`}
                  onChange={(event) => update(person.id, 'name', event.target.value)}
                />
                <InputExample id={`${nameId}-example`}>{example.name}</InputExample>
              </div>

              <div className="min-w-0">
                <label htmlFor={titleId} className={FIELD_LABEL}>
                  Chức vụ {label} {index + 1}
                </label>
                <input
                  id={titleId}
                  className={FIELD_INPUT}
                  value={person.title}
                  aria-invalid={invalid.has(titleId) || undefined}
                  aria-describedby={`${titleId}-example`}
                  onChange={(event) => update(person.id, 'title', event.target.value)}
                />
                <InputExample id={`${titleId}-example`}>{example.title}</InputExample>
              </div>
            </div>

            {people.length > 1 && (
              <button
                type="button"
                className="mt-2 text-sm text-red-700 underline"
                onClick={() => onChange(people.filter(({ id }) => id !== person.id))}
              >
                Xóa {label} {index + 1}
              </button>
            )}
          </div>
        );
      })}

      <button
        type="button"
        className={BUTTON}
        onClick={() => onChange([...people, emptyPerson()])}
      >
        + Thêm {label}
      </button>
    </div>
  );
}
