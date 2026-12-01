import { Cron } from 'croner';
import cronstrue from 'cronstrue/i18n';
import { toIana } from '@/lib/timezones';

/** February 31st never happens, so a job with this cron never runs. */
export const PAUSED_CRON = '0 0 31 2 *';

export type CronBuilder =
  | { mode: 'minutes'; every: number }
  | { mode: 'hours'; every: number; minute: number }
  | { mode: 'daily'; hour: number; minute: number }
  | { mode: 'weekly'; days: number[]; hour: number; minute: number }
  | { mode: 'monthly'; day: number; hour: number; minute: number };

export type CronMode = CronBuilder['mode'];

export function defaultBuilder(mode: CronMode): CronBuilder {
  switch (mode) {
    case 'minutes':
      return { mode, every: 5 };
    case 'hours':
      return { mode, every: 1, minute: 0 };
    case 'daily':
      return { mode, hour: 3, minute: 0 };
    case 'weekly':
      return { mode, days: [1, 2, 3, 4, 5], hour: 8, minute: 0 };
    case 'monthly':
      return { mode, day: 1, hour: 3, minute: 0 };
  }
}

export function buildCron(b: CronBuilder): string {
  switch (b.mode) {
    case 'minutes':
      return b.every <= 1 ? '* * * * *' : `*/${b.every} * * * *`;
    case 'hours':
      return b.every <= 1 ? `${b.minute} * * * *` : `${b.minute} */${b.every} * * *`;
    case 'daily':
      return `${b.minute} ${b.hour} * * *`;
    case 'weekly': {
      const days = [...new Set(b.days)].sort((a, c) => a - c);
      return `${b.minute} ${b.hour} * * ${days.length ? days.join(',') : '1'}`;
    }
    case 'monthly':
      return `${b.minute} ${b.hour} ${b.day} * *`;
  }
}

const NUM = /^\d+$/;
const STEP = /^\*\/(\d+)$/;

function inRange(value: string, min: number, max: number): number | null {
  if (!NUM.test(value)) return null;
  const n = Number(value);
  return n >= min && n <= max ? n : null;
}

function parseDays(field: string): number[] | null {
  const days = new Set<number>();
  for (const part of field.split(',')) {
    const range = part.match(/^(\d)-(\d)$/);
    if (range) {
      const from = Number(range[1]);
      const to = Number(range[2]);
      if (from > to || to > 7) return null;
      for (let d = from; d <= to; d++) days.add(d % 7);
      continue;
    }
    const day = inRange(part, 0, 7);
    if (day === null) return null;
    days.add(day % 7);
  }
  return [...days].sort((a, b) => a - b);
}

/** Recognises the simple shapes the builder can produce. Anything else returns null. */
export function parseCron(expression: string): CronBuilder | null {
  const fields = expression.trim().split(/\s+/);
  if (fields.length !== 5) return null;
  const [min, hour, dom, month, dow] = fields;
  if (month !== '*') return null;

  if (hour === '*' && dom === '*' && dow === '*') {
    if (min === '*') return { mode: 'minutes', every: 1 };
    const step = min.match(STEP);
    if (step) return { mode: 'minutes', every: Number(step[1]) };
    const minute = inRange(min, 0, 59);
    if (minute !== null) return { mode: 'hours', every: 1, minute };
    return null;
  }

  const minute = inRange(min, 0, 59);
  if (minute === null) return null;

  const hourStep = hour.match(STEP);
  if (hourStep && dom === '*' && dow === '*') {
    return { mode: 'hours', every: Number(hourStep[1]), minute };
  }

  const h = inRange(hour, 0, 23);
  if (h === null) return null;

  if (dom === '*' && dow === '*') return { mode: 'daily', hour: h, minute };
  if (dom === '*') {
    const days = parseDays(dow);
    return days ? { mode: 'weekly', days, hour: h, minute } : null;
  }
  if (dow === '*') {
    const day = inRange(dom, 1, 31);
    return day !== null ? { mode: 'monthly', day, hour: h, minute } : null;
  }
  return null;
}

export interface CronPreview {
  runs: Date[];
  /** IANA zone the runs were computed in; null when the job zone was not recognised (UTC used). */
  timeZone: string | null;
  error: string | null;
}

export function previewCron(
  expression: string,
  timeZoneId: string | undefined,
  count = 10,
  from?: Date,
): CronPreview {
  const timeZone = toIana(timeZoneId);
  try {
    const cron = new Cron(expression.trim(), { timezone: timeZone ?? 'UTC', paused: true });
    return { runs: cron.nextRuns(count, from), timeZone, error: null };
  } catch (e) {
    return { runs: [], timeZone, error: e instanceof Error ? e.message : String(e) };
  }
}

export function isValidCron(expression: string): boolean {
  return previewCron(expression, 'UTC', 1).error === null;
}

export function describeCron(expression: string, locale: string): string | null {
  try {
    return cronstrue.toString(expression.trim(), {
      locale,
      use24HourTimeFormat: true,
      throwExceptionOnParseError: true,
    });
  } catch {
    return null;
  }
}
