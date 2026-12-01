import { describe, expect, it } from 'vitest';
import { formatDateTime, parseApiDate, relativeTime } from '@/lib/format';

describe('format', () => {
  it('parses API timestamps with and without a zone as UTC', () => {
    expect(parseApiDate('2026-12-01T07:33:50Z')?.toISOString()).toBe('2026-12-01T07:33:50.000Z');
    expect(parseApiDate('2026-12-01T07:33:50')?.toISOString()).toBe('2026-12-01T07:33:50.000Z');
    expect(parseApiDate('2026-12-01T08:33:50+01:00')?.toISOString()).toBe(
      '2026-12-01T07:33:50.000Z',
    );
    expect(parseApiDate('')).toBeNull();
    expect(parseApiDate('garbage')).toBeNull();
  });

  it('formats relative times', () => {
    const now = Date.parse('2026-12-01T12:00:00Z');
    expect(relativeTime(new Date(now + 5 * 60000), 'en', now)).toBe('in 5 minutes');
    expect(relativeTime(new Date(now + 3 * 3600000), 'en', now)).toBe('in 3 hours');
    expect(relativeTime(new Date(now + 4 * 86400000), 'en', now)).toBe('in 4 days');
  });

  it('formats in the requested zone', () => {
    const text = formatDateTime(new Date('2026-12-01T23:30:00Z'), 'en-GB', 'Europe/Prague');
    expect(text).toContain('2 Dec');
    expect(text).toContain('00:30');
  });
});
