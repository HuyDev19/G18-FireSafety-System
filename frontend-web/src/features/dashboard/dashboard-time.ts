const zone = 'Asia/Ho_Chi_Minh';
const date = new Intl.DateTimeFormat('vi-VN', { timeZone: zone, day: '2-digit', month: '2-digit', year: 'numeric' });
const time = new Intl.DateTimeFormat('vi-VN', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

export function formatUpdate(instant: string) {
  const value = new Date(instant);
  return time.format(value) + ' ' + date.format(value);
}

export function expiryStatus(expiresAt: string, generatedAt: string) {
  // UTC+7 calendar days, including when two timestamps are less than 24 hours apart.
  const localDay = (instant: string) => Math.floor((Date.parse(instant) + 7 * 3600000) / 86400000);
  const days = localDay(expiresAt) - localDay(generatedAt);
  const label = days === 0 ? 'Hết hạn hôm nay' : days < 0 ? 'Đã quá hạn ' + -days + ' ngày' : 'Còn ' + days + ' ngày';
  return { label, tone: days <= 3 ? 'red' : days <= 14 ? 'amber' : 'gray', date: date.format(new Date(expiresAt)) };
}
