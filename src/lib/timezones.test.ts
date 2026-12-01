import { describe, expect, it } from 'vitest';
import { WINDOWS_TO_IANA, shortTimeZone, toIana } from '@/lib/timezones';

describe('timezones', () => {
  it('maps every Windows id to a zone the runtime knows', () => {
    for (const [windows, iana] of Object.entries(WINDOWS_TO_IANA)) {
      expect(() => new Intl.DateTimeFormat('en', { timeZone: iana }), windows).not.toThrow();
    }
  });

  it('resolves Windows ids, IANA ids, empty and unknown values', () => {
    expect(toIana('Central Europe Standard Time')).toBe('Europe/Budapest');
    expect(toIana('Europe/Prague')).toBe('Europe/Prague');
    expect(toIana('')).toBe('UTC');
    expect(toIana(undefined)).toBe('UTC');
    expect(toIana('Nowhere Standard Time')).toBeNull();
  });

  it('shortens Windows ids', () => {
    expect(shortTimeZone('Central Europe Standard Time')).toBe('Central Europe');
    expect(shortTimeZone('Europe/Prague')).toBe('Europe/Prague');
    expect(shortTimeZone(undefined)).toBe('-');
  });
});
