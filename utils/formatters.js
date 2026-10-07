/**
 * utils/formatters.js
 * Generic display formatters. These take real data as arguments —
 * they never embed academic content themselves. For example, the
 * "uploads" list on the homepage currently hardcodes strings like
 * "2h ago"; once that section is wired to a service, it can call
 * formatRelativeTime(realDate) instead.
 */

export function formatDate(date, locale = 'en-US', options = { year: 'numeric', month: 'short', day: 'numeric' }) {
  const d = date instanceof Date ? date : new Date(date);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(locale, options);
}

export function formatRelativeTime(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';

  const diffSeconds = Math.round((d.getTime() - Date.now()) / 1000);
  const divisions = [
    { amount: 60, unit: 'second' },
    { amount: 60, unit: 'minute' },
    { amount: 24, unit: 'hour' },
    { amount: 7, unit: 'day' },
    { amount: 4.34524, unit: 'week' },
    { amount: 12, unit: 'month' },
    { amount: Number.POSITIVE_INFINITY, unit: 'year' },
  ];

  let duration = diffSeconds;
  for (const { amount, unit } of divisions) {
    if (Math.abs(duration) < amount) {
      return new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(Math.round(duration), unit);
    }
    duration /= amount;
  }
  return '';
}

export function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  const decimals = unitIndex > 0 && value < 10 ? 1 : 0;
  return `${value.toFixed(decimals)} ${units[unitIndex]}`;
}

export function truncate(text, maxLength = 80, ellipsis = '…') {
  if (typeof text !== 'string') return '';
  return text.length > maxLength ? `${text.slice(0, maxLength).trimEnd()}${ellipsis}` : text;
}
