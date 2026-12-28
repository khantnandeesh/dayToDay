export function bytes(value = 0) {
  if (!value) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const power = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length - 1);
  return `${(value / 1024 ** power).toFixed(power && value / 1024 ** power < 10 ? 1 : 0)} ${units[power]}`;
}

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

export function ago(date) {
  if (!date) return 'Never';
  const seconds = (new Date(date) - Date.now()) / 1000;
  const size = Math.abs(seconds);
  if (size < 60) return 'Just now';
  if (size < 3600) return relative.format(Math.round(seconds / 60), 'minute');
  if (size < 86_400) return relative.format(Math.round(seconds / 3600), 'hour');
  if (size < 86_400 * 30) return relative.format(Math.round(seconds / 86_400), 'day');
  return day(date);
}

export const day = (date) => new Date(date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
export const time = (date) => new Date(date).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

/** LOGIN_FAILED → Login failed */
export const eventLabel = (event = '') => event.charAt(0) + event.slice(1).toLowerCase().replaceAll('_', ' ');
