import { describe, expect, it } from 'vitest';
import en from '@/locales/en.json';
import cs from '@/locales/cs.json';

type Messages = { [key: string]: string | Messages };

function flatten(messages: Messages, prefix = ''): string[] {
  return Object.entries(messages).flatMap(([key, value]) =>
    typeof value === 'string' ? [prefix + key] : flatten(value, `${prefix}${key}.`),
  );
}

const sources = import.meta.glob('/src/**/*.{vue,ts}', {
  query: '?raw',
  import: 'default',
  eager: true,
});

describe('locales', () => {
  const enKeys = flatten(en).sort();

  it('cs has exactly the en keys', () => {
    expect(flatten(cs).sort()).toEqual(enKeys);
  });

  it('every literal key used in the code exists', () => {
    const used = new Set<string>();
    for (const [file, content] of Object.entries(sources)) {
      if (file.endsWith('.test.ts')) continue;
      for (const match of (content as string).matchAll(/\bt\('([a-zA-Z]+\.[a-zA-Z.]+)'/g))
        used.add(match[1]);
      for (const match of (content as string).matchAll(/label: '([a-z]+\.[a-zA-Z.]+)'/g))
        used.add(match[1]);
    }
    expect(used.size).toBeGreaterThan(50);
    expect([...used].filter((key) => !enKeys.includes(key))).toEqual([]);
  });
});
