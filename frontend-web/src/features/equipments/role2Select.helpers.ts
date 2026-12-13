export interface Role2SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export function selectedOptionIndex(options: readonly Role2SelectOption[], value: string): number {
  return options.findIndex((option) => option.value === value);
}

export function boundaryOptionIndex(options: readonly Role2SelectOption[], direction: -1 | 1): number {
  if (direction === 1) return options.findIndex((option) => !option.disabled);
  for (let index = options.length - 1; index >= 0; index--) {
    if (!options[index].disabled) return index;
  }
  return -1;
}

export function nextOptionIndex(
  options: readonly Role2SelectOption[],
  currentIndex: number,
  direction: -1 | 1,
): number {
  if (!options.length) return -1;
  const start = currentIndex >= 0 ? currentIndex : direction === 1 ? -1 : 0;
  for (let step = 1; step <= options.length; step++) {
    const index = (start + direction * step + options.length) % options.length;
    if (!options[index].disabled) return index;
  }
  return -1;
}

export function normalizeSelectText(value: string): string {
  return value.trim().toLocaleLowerCase('vi-VN').normalize('NFD')
    .replace(/\p{Diacritic}/gu, '').replace(/đ/g, 'd');
}

export function typeaheadOptionIndex(
  options: readonly Role2SelectOption[],
  query: string,
  currentIndex: number,
): number {
  const target = normalizeSelectText(query);
  if (!target || !options.length) return -1;
  const start = currentIndex >= 0 ? currentIndex + 1 : 0;
  for (let step = 0; step < options.length; step++) {
    const index = (start + step) % options.length;
    if (!options[index].disabled && normalizeSelectText(options[index].label).startsWith(target)) return index;
  }
  return -1;
}
