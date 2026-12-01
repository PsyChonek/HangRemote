import { describe, expect, it } from 'vitest';
import { dataCatalog, jobTypeCatalog, metadataCatalog } from '@/lib/catalog';
import type { RecurringJob } from '@/types';

function job(jobId: number, jobType: string, extra: Partial<RecurringJob> = {}): RecurringJob {
  return {
    jobId,
    displayName: `Job ${jobId}`,
    jobType,
    cronExpression: '* * * * *',
    timeZoneId: 'UTC',
    ...extra,
  };
}

const jobs = [
  job(1, 'Mail', {
    data: [{ name: 'url', value: '/a', jobDataType: 'get' }],
    metadata: [
      { name: 'retries', value: '0' },
      { name: '_originalCron', value: '0 3 * * *' },
    ],
  }),
  job(2, 'Mail', {
    data: [
      { name: 'url', value: '/b', jobDataType: 'post' },
      { name: 'body', value: '{}', jobDataType: 'post' },
    ],
  }),
  job(3, 'Cleanup', { metadata: [{ name: 'custom', value: 'x' }] }),
];

describe('metadataCatalog', () => {
  const rows = metadataCatalog(jobs, [
    { name: 'retries', valueType: 'int', description: 'Retry count' },
    { name: 'timeout', valueType: 'int' },
  ]);

  it('lists documented and used keys, internal keys last', () => {
    expect(rows.map((r) => r.name)).toEqual(['custom', 'retries', 'timeout', '_originalCron']);
  });

  it('links usages and options', () => {
    const retries = rows.find((r) => r.name === 'retries')!;
    expect(retries.option?.valueType).toBe('int');
    expect(retries.usages.map((u) => [u.job.jobId, u.value])).toEqual([[1, '0']]);
    expect(rows.find((r) => r.name === 'timeout')!.usages).toEqual([]);
    expect(rows.find((r) => r.name === 'custom')!.option).toBeNull();
  });
});

describe('dataCatalog', () => {
  it('groups data keys with method and value', () => {
    const rows = dataCatalog(jobs);
    expect(rows.map((r) => r.name)).toEqual(['body', 'url']);
    expect(rows[1].usages.map((u) => [u.job.jobId, u.method, u.value])).toEqual([
      [1, 'get', '/a'],
      [2, 'post', '/b'],
    ]);
  });
});

describe('jobTypeCatalog', () => {
  it('collects keys per job type', () => {
    const rows = jobTypeCatalog(jobs);
    expect(rows.map((r) => r.jobType)).toEqual(['Cleanup', 'Mail']);
    expect(rows[1].jobs).toHaveLength(2);
    expect(rows[1].dataKeys).toEqual(['body', 'url']);
    expect(rows[1].metadataKeys).toEqual(['_originalCron', 'retries']);
  });
});
