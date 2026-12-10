function utcDate(year: number, month: number, day: number): Date {
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return date;
}

function dayString(date: Date): string {
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isEquipmentCalendarDay(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match || match[1] === '0000') return false;
  const date = utcDate(Number(match[1]), Number(match[2]), Number(match[3]));
  return date.getUTCFullYear() === Number(match[1])
    && date.getUTCMonth() === Number(match[2]) - 1
    && date.getUTCDate() === Number(match[3]);
}

export function parseEquipmentDateInput(text: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text.trim());
  if (!match || match[3] === '0000') return null;
  const day = `${match[3]}-${match[2]}-${match[1]}`;
  return isEquipmentCalendarDay(day) ? day : null;
}

export function formatEquipmentDateInput(day: string): string {
  return isEquipmentCalendarDay(day)
    ? `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`
    : day;
}

export function maskEquipmentDateDigits(digits: string): string {
  const value = digits.slice(0, 8);
  return value.slice(0, 2) + (value.length >= 2 ? `/${value.slice(2, 4)}` : '')
    + (value.length >= 4 ? `/${value.slice(4)}` : '');
}

export function digitCount(value: string): number {
  return value.replace(/\D/g, '').length;
}

export function caretAfterDigits(value: string, count: number, forward = true): number {
  if (!count) return 0;
  let position = 0;
  let seen = 0;
  while (position < value.length && seen < count) {
    if (/\d/.test(value[position])) seen++;
    position++;
  }
  return forward && value[position] === '/' ? position + 1 : position;
}

export function equipmentToday(): string {
  const now = new Date();
  return `${String(now.getFullYear()).padStart(4, '0')}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function shiftEquipmentDay(day: string, amount: number): string {
  if (!isEquipmentCalendarDay(day)) return day;
  const date = utcDate(Number(day.slice(0, 4)), Number(day.slice(5, 7)), Number(day.slice(8, 10)));
  date.setUTCDate(date.getUTCDate() + amount);
  const year = date.getUTCFullYear();
  return year >= 1 && year <= 9999 ? dayString(date) : day;
}

export function shiftEquipmentMonth(day: string, amount: number): string {
  if (!isEquipmentCalendarDay(day)) return day;
  const year = Number(day.slice(0, 4));
  const month = Number(day.slice(5, 7));
  const first = utcDate(year, month, 1);
  first.setUTCMonth(first.getUTCMonth() + amount);
  if (first.getUTCFullYear() < 1 || first.getUTCFullYear() > 9999) return day;
  const nextMonth = dayString(first);
  const last = utcDate(first.getUTCFullYear(), first.getUTCMonth() + 2, 0);
  return `${nextMonth.slice(0, 7)}-${String(Math.min(Number(day.slice(8, 10)), last.getUTCDate())).padStart(2, '0')}`;
}
