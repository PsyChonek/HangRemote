import type { MetadataOption, RecurringJob } from '@/types';

export interface KeyUsage {
  job: RecurringJob;
  value: string;
  method?: 'get' | 'post';
}

export interface MetadataRow {
  name: string;
  option: MetadataOption | null;
  usages: KeyUsage[];
  /** Keys starting with "_" are written by tools (HangRemote stores _originalCron). */
  internal: boolean;
}

export interface DataRow {
  name: string;
  usages: KeyUsage[];
}

export interface JobTypeRow {
  jobType: string;
  jobs: RecurringJob[];
  dataKeys: string[];
  metadataKeys: string[];
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

/** Documented options plus every metadata key a job actually uses. */
export function metadataCatalog(jobs: RecurringJob[], options: MetadataOption[]): MetadataRow[] {
  const rows = new Map<string, MetadataRow>();
  const row = (name: string) => {
    let r = rows.get(name);
    if (!r) {
      r = { name, option: null, usages: [], internal: name.startsWith('_') };
      rows.set(name, r);
    }
    return r;
  };
  for (const option of options) row(option.name).option = option;
  for (const job of jobs) {
    for (const item of job.metadata ?? []) row(item.name).usages.push({ job, value: item.value });
  }
  return [...rows.values()].sort((a, b) => Number(a.internal) - Number(b.internal) || byName(a, b));
}

export function dataCatalog(jobs: RecurringJob[]): DataRow[] {
  const rows = new Map<string, DataRow>();
  for (const job of jobs) {
    for (const item of job.data ?? []) {
      const r = rows.get(item.name) ?? { name: item.name, usages: [] };
      r.usages.push({ job, value: item.value, method: item.jobDataType });
      rows.set(item.name, r);
    }
  }
  return [...rows.values()].sort(byName);
}

/** What each job type is configured with across all its jobs. */
export function jobTypeCatalog(jobs: RecurringJob[]): JobTypeRow[] {
  const rows = new Map<string, JobTypeRow>();
  for (const job of jobs) {
    const r = rows.get(job.jobType) ?? {
      jobType: job.jobType,
      jobs: [],
      dataKeys: [],
      metadataKeys: [],
    };
    r.jobs.push(job);
    r.dataKeys = [...new Set([...r.dataKeys, ...(job.data ?? []).map((d) => d.name)])].sort();
    r.metadataKeys = [
      ...new Set([...r.metadataKeys, ...(job.metadata ?? []).map((m) => m.name)]),
    ].sort();
    rows.set(job.jobType, r);
  }
  return [...rows.values()].sort((a, b) => a.jobType.localeCompare(b.jobType));
}
