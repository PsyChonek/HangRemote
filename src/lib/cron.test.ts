import { describe, expect, it } from 'vitest';
import {
  PAUSED_CRON,
  buildCron,
  defaultBuilder,
  describeCron,
  isValidCron,
  parseCron,
  previewCron,
  type CronBuilder,
} from '@/lib/cron';

describe('buildCron / parseCron', () => {
  const cases: [CronBuilder, string][] = [
    [{ mode: 'minutes', every: 1 }, '* * * * *'],
    [{ mode: 'minutes', every: 15 }, '*/15 * * * *'],
    [{ mode: 'hours', every: 1, minute: 30 }, '30 * * * *'],
    [{ mode: 'hours', every: 6, minute: 0 }, '0 */6 * * *'],
    [{ mode: 'daily', hour: 3, minute: 5 }, '5 3 * * *'],
    [{ mode: 'weekly', days: [1, 3, 5], hour: 8, minute: 0 }, '0 8 * * 1,3,5'],
    [{ mode: 'monthly', day: 15, hour: 23, minute: 59 }, '59 23 15 * *'],
  ];

  it.each(cases)('round-trips %j', (builder, expression) => {
    expect(buildCron(builder)).toBe(expression);
    expect(parseCron(expression)).toEqual(builder);
  });

  it('expands weekday ranges and treats 7 as Sunday', () => {
    expect(parseCron('0 9 * * 1-5')).toEqual({
      mode: 'weekly',
      days: [1, 2, 3, 4, 5],
      hour: 9,
      minute: 0,
    });
    expect(parseCron('0 9 * * 7')).toMatchObject({ days: [0] });
  });

  it('returns null for shapes the builder cannot show', () => {
    expect(parseCron(PAUSED_CRON)).toBeNull();
    expect(parseCron('0 0 1 1 *')).toBeNull();
    expect(parseCron('0 0 1 * 1')).toBeNull();
    expect(parseCron('0 0 0 * * *')).toBeNull();
    expect(parseCron('0 25 * * *')).toBeNull();
  });

  it('never builds an empty weekday list', () => {
    expect(buildCron({ mode: 'weekly', days: [], hour: 1, minute: 0 })).toBe('0 1 * * 1');
  });

  it('builds a valid expression for every default', () => {
    for (const mode of ['minutes', 'hours', 'daily', 'weekly', 'monthly'] as const) {
      expect(isValidCron(buildCron(defaultBuilder(mode)))).toBe(true);
    }
  });
});

describe('previewCron', () => {
  const from = new Date('2026-03-27T12:00:00Z');

  it('computes runs in the job time zone, including DST change', () => {
    const { runs, timeZone, error } = previewCron(
      '0 3 * * *',
      'Central Europe Standard Time',
      3,
      from,
    );
    expect(error).toBeNull();
    expect(timeZone).toBe('Europe/Budapest');
    // 03:00 CET is 02:00Z; after the switch on 29 March, 03:00 CEST is 01:00Z.
    expect(runs.map((d) => d.toISOString())).toEqual([
      '2026-03-28T02:00:00.000Z',
      '2026-03-29T01:00:00.000Z',
      '2026-03-30T01:00:00.000Z',
    ]);
  });

  it('accepts IANA ids and falls back to UTC for unknown ids', () => {
    expect(previewCron('0 3 * * *', 'Europe/Prague', 1, from).timeZone).toBe('Europe/Prague');
    const unknown = previewCron('0 3 * * *', 'Mars Standard Time', 1, from);
    expect(unknown.timeZone).toBeNull();
    expect(unknown.runs[0].toISOString()).toBe('2026-03-28T03:00:00.000Z');
  });

  it('supports Hangfire six-field expressions with seconds', () => {
    const { runs } = previewCron('30 */10 * * * *', 'UTC', 2, from);
    expect(runs.map((d) => d.toISOString())).toEqual([
      '2026-03-27T12:00:30.000Z',
      '2026-03-27T12:10:30.000Z',
    ]);
  });

  it('reports invalid expressions', () => {
    expect(previewCron('not a cron', 'UTC').error).not.toBeNull();
    expect(isValidCron('99 * * * *')).toBe(false);
  });

  it('the paused cron never runs', () => {
    expect(previewCron(PAUSED_CRON, 'UTC', 5, from).runs).toEqual([]);
  });
});

describe('describeCron', () => {
  it('describes in English and Czech', () => {
    expect(describeCron('*/5 * * * *', 'en')).toBe('Every 5 minutes');
    expect(describeCron('*/5 * * * *', 'cs')).toBeTruthy();
  });

  it('returns null for garbage', () => {
    expect(describeCron('nope', 'en')).toBeNull();
  });
});
