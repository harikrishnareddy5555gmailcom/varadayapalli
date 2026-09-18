import { describe, it, expect } from 'vitest';
import {
  parseIndiaDateTimeToIso,
  formatIndiaTimeForInput,
  formatIndiaDateForInput,
  formatTimeValue12Hour,
  formatIndiaDateTimeRange,
} from '@/lib/dateTime';

describe('dateTime utilities', () => {
  describe('parseIndiaDateTimeToIso', () => {
    it('accurately parses date and time to IST ISO string', () => {
      const iso = parseIndiaDateTimeToIso('2026-09-20', '10:00');
      expect(iso).toBe('2026-09-20T04:30:00.000Z');
    });

    it('defaults to 00:00:00 IST when time is omitted', () => {
      const iso = parseIndiaDateTimeToIso('2026-09-20', '');
      expect(iso).toBe('2026-09-19T18:30:00.000Z');
    });

    it('correctly handles afternoon and evening times', () => {
      const iso = parseIndiaDateTimeToIso('2026-09-20', '18:30');
      expect(iso).toBe('2026-09-20T13:00:00.000Z');
    });

    it('returns null for empty date', () => {
      expect(parseIndiaDateTimeToIso('', '10:00')).toBeNull();
    });

    it('round-trips between parse and format for input', () => {
      const initialDate = '2026-09-20';
      const initialTime = '14:30';
      const iso = parseIndiaDateTimeToIso(initialDate, initialTime);
      expect(iso).not.toBeNull();

      const parsedDate = formatIndiaDateForInput(iso!);
      const parsedTime = formatIndiaTimeForInput(iso!);
      expect(parsedDate).toBe(initialDate);
      expect(parsedTime).toBe(initialTime);
    });
  });

  describe('formatTimeValue12Hour', () => {
    it('formats 24-hour time to 12-hour AM/PM', () => {
      expect(formatTimeValue12Hour('00:00')).toBe('12:00 AM');
      expect(formatTimeValue12Hour('10:00')).toBe('10:00 AM');
      expect(formatTimeValue12Hour('12:00')).toBe('12:00 PM');
      expect(formatTimeValue12Hour('14:30')).toBe('2:30 PM');
      expect(formatTimeValue12Hour('23:59')).toBe('11:59 PM');
    });
  });

  describe('formatIndiaDateTimeRange', () => {
    it('formats same-day time range cleanly', () => {
      const startIso = parseIndiaDateTimeToIso('2026-09-20', '10:00')!;
      const endIso = parseIndiaDateTimeToIso('2026-09-20', '13:00')!;
      const range = formatIndiaDateTimeRange(startIso, endIso);
      expect(range).toContain('10:00 AM');
      expect(range).toContain('1:00 PM');
    });
  });
});
