const INDIA_TIME_ZONE = 'Asia/Kolkata';
const INDIA_LOCALE = 'en-IN';

type DateLike = Date | string | number;

const normalizeDate = (value: DateLike): Date | null => {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const normalizeDayPeriod = (value: string) => value.replace(/\bam\b/gi, 'AM').replace(/\bpm\b/gi, 'PM');

export const formatInIndia = (
  value: DateLike,
  options: Intl.DateTimeFormatOptions,
  fallback = '',
) => {
  const date = normalizeDate(value);
  if (!date) return fallback;
  return normalizeDayPeriod(
    new Intl.DateTimeFormat(INDIA_LOCALE, {
      timeZone: INDIA_TIME_ZONE,
      ...options,
    }).format(date),
  );
};

export const formatIndiaDate = (value: DateLike, fallback = '') =>
  formatInIndia(value, { day: '2-digit', month: 'short', year: 'numeric' }, fallback);

export const formatIndiaDateShort = (value: DateLike, fallback = '') =>
  formatInIndia(value, { day: 'numeric', month: 'short' }, fallback);

export const formatIndiaMonthYear = (value: DateLike, fallback = '') =>
  formatInIndia(value, { month: 'long', year: 'numeric' }, fallback);

export const formatIndiaTime = (value: DateLike, fallback = '') =>
  formatInIndia(value, { hour: 'numeric', minute: '2-digit', hour12: true }, fallback);

export const formatIndiaTimeWithSeconds = (value: DateLike, fallback = '') =>
  formatInIndia(value, { hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true }, fallback);

export const formatIndiaDateTime = (value: DateLike, fallback = '') =>
  formatInIndia(
    value,
    { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true },
    fallback,
  );

export const formatIndiaDateParts = (value: DateLike) => {
  const date = normalizeDate(value);
  if (!date) return null;

  const parts = new Intl.DateTimeFormat(INDIA_LOCALE, {
    timeZone: INDIA_TIME_ZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    hourCycle: 'h23',
  }).formatToParts(date);

  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';
  let hour = get('hour');
  if (hour === '24') hour = '00';

  return {
    day: get('day'),
    month: get('month'),
    year: get('year'),
    hour,
    minute: get('minute'),
  };
};

export const formatIndiaDateForInput = (value: DateLike, fallback = '') => {
  const date = normalizeDate(value);
  if (!date) return fallback;

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: INDIA_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';
  const year = get('year');
  const month = get('month');
  const day = get('day');

  return year && month && day ? `${year}-${month}-${day}` : fallback;
};

export const formatIndiaTimeForInput = (value: DateLike, fallback = '') => {
  const parts = formatIndiaDateParts(value);
  if (!parts) return fallback;
  const hour = parts.hour === '24' ? '00' : parts.hour.padStart(2, '0');
  return `${hour}:${parts.minute.padStart(2, '0')}`;
};

/**
 * Converts Indian Standard Date + Time input values (YYYY-MM-DD and HH:mm)
 * to an accurate UTC ISO string with the fixed Asia/Kolkata (+05:30) offset.
 * Prevents timezone shifting when saving to PostgreSQL TIMESTAMPTZ columns.
 */
export const parseIndiaDateTimeToIso = (dateStr: string, timeStr?: string | null): string | null => {
  if (!dateStr || !dateStr.trim()) return null;
  const cleanDate = dateStr.trim();
  const cleanTime = (timeStr || '00:00').trim();
  const match = cleanTime.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  const hh = match ? match[1].padStart(2, '0') : '00';
  const mm = match ? match[2] : '00';
  const ss = match && match[3] ? match[3] : '00';

  // Indian Standard Time (IST) is strictly UTC+05:30
  const offsetString = `${cleanDate}T${hh}:${mm}:${ss}+05:30`;
  const parsed = new Date(offsetString);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
};

export const formatTimeValue12Hour = (value: string | null | undefined, fallback = '') => {
  if (!value) return fallback;

  const trimmed = value.trim();
  const match = trimmed.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!match) return trimmed;

  const hours = Number(match[1]);
  const minutes = match[2];
  if (Number.isNaN(hours) || hours > 23) return trimmed;

  const suffix = hours >= 12 ? 'PM' : 'AM';
  const displayHour = hours % 12 || 12;
  return `${displayHour}:${minutes} ${suffix}`;
};

export const formatIndiaDateTimeRange = (start: DateLike, end?: DateLike | null, fallback = '') => {
  const startText = formatIndiaDateTime(start, fallback);
  if (!startText) return fallback;
  if (!end) return startText;

  const startParts = formatIndiaDateParts(start);
  const endParts = formatIndiaDateParts(end);
  if (!endParts || !startParts) return startText;

  const sameDay =
    startParts.year === endParts.year &&
    startParts.month === endParts.month &&
    startParts.day === endParts.day;

  return sameDay
    ? `${startText} - ${formatIndiaTime(end, fallback)}`
    : `${startText} - ${formatIndiaDateTime(end, fallback)}`;
};

export const getIndiaTodayDateInputValue = () => formatIndiaDateForInput(new Date());
