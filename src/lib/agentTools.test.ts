import { describe, expect, it, vi } from 'vitest';
import en from '@/locales/en.json';
import { PAUSED_CRON } from '@/lib/cron';
import {
  createAgentTools,
  parseJobId,
  resolveEnvironment,
  type AgentApi,
  type AgentToolDeps,
} from '@/lib/agentTools';
import type { ApiTarget, Plugin, RecurringJob } from '@/types';

const SECRET_HEADER = 'static-header-secret';

const plugins: Plugin[] = [
  {
    id: 'demo',
    name: 'Demo',
    auth: { header: 'X-Api-Key' },
    headers: { 'X-Tenant-Token': SECRET_HEADER },
    environments: [
      { id: 'staging', name: 'Staging', baseUrl: 'http://localhost:5180/api', production: false },
      { id: 'production', name: 'Production', baseUrl: 'https://jobs.test/api', production: true },
    ],
  },
  {
    id: 'other',
    name: 'Other',
    headers: {},
    environments: [
      { id: 'staging', name: 'Staging', baseUrl: 'http://localhost:5181/api', production: false },
      { id: 'qa', name: 'QA', baseUrl: 'http://localhost:5182/api', production: false },
    ],
  },
];

function job(jobId: number, overrides: Partial<RecurringJob> = {}): RecurringJob {
  return {
    jobId,
    displayName: `Job ${jobId}`,
    jobType: jobId % 2 ? 'Billing.Export' : 'Mail.Send',
    cronExpression: '0 2 * * *',
    timeZoneId: 'UTC',
    nextExecution: '2026-12-02T02:00:00',
    lastExecution: '2026-12-01T02:00:00',
    data: [{ name: 'Url', value: '/export', jobDataType: 'post' }],
    metadata: [{ name: 'RetryAttempts', value: '3' }],
    ...overrides,
  };
}

/** Looks the key up in en.json and fills {placeholders}, like vue-i18n does. */
function t(key: string, params: Record<string, unknown> = {}): string {
  const message = key
    .split('.')
    .reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], en);
  if (typeof message !== 'string') throw new Error(`Missing message ${key}`);
  return message.replace(/\{(\w+)\}/g, (_, name) => String(params[name]));
}

function setup(jobs: RecurringJob[] = [job(1), job(2), job(3, { cronExpression: PAUSED_CRON })]) {
  const api = {
    listJobs: vi.fn(async () => jobs),
    getJob: vi.fn(async (_target: ApiTarget, jobId: number) => {
      const found = jobs.find((j) => j.jobId === jobId);
      if (!found) throw new Error(`Job ${jobId} not found`);
      return found;
    }),
    metadataOptions: vi.fn(async () => [
      { name: 'RetryAttempts', description: 'Retries.', valueType: 'int' },
    ]),
    createJob: vi.fn(async () => null),
    updateJob: vi.fn(async () => null),
    deleteJob: vi.fn(async () => null),
    triggerJob: vi.fn(async () => null),
    pauseJob: vi.fn(async () => null),
    resumeJob: vi.fn(async () => null),
  } satisfies AgentApi;
  const deps = {
    plugins: async () => plugins,
    activeEnvironment: vi.fn((): string | null => 'demo/staging'),
    api,
    originalCron: vi.fn((j: RecurringJob) => (j.jobId === 3 ? '0 2 * * *' : null)),
    refresh: vi.fn(async () => undefined),
    t,
    summaryLookupMs: 20,
  } satisfies AgentToolDeps;
  const tools = createAgentTools(deps);
  const tool = (name: string) => {
    const found = tools.find((x) => x.name === name);
    if (!found) throw new Error(`No tool ${name}`);
    return found;
  };
  const call = async (name: string, args: unknown) => tool(name).handler(args);
  const summary = async (name: string, args: unknown) => tool(name).confirmSummary!(args);
  return { api, deps, tools, tool, call, summary };
}

const WRITE_TOOLS = [
  'create_job',
  'delete_job',
  'pause_job',
  'resume_job',
  'trigger_job',
  'update_job_schedule',
];

describe('resolveEnvironment', () => {
  it('accepts the full id', () => {
    const env = resolveEnvironment(plugins, 'other/staging', null, true);
    expect(env.target).toEqual({ pluginId: 'other', envId: 'staging' });
    expect(env.label).toBe('Other / Staging');
  });

  it('accepts a bare environment id only when one plugin has it', () => {
    expect(resolveEnvironment(plugins, 'qa', null, true).id).toBe('other/qa');
    expect(() => resolveEnvironment(plugins, 'staging', null, true)).toThrow(
      /demo\/staging, other\/staging/,
    );
  });

  it('lists the known ids for an unknown environment', () => {
    expect(() => resolveEnvironment(plugins, 'prod', null, false)).toThrow(
      'Unknown environment "prod". Known environments: demo/staging, demo/production, other/staging, other/qa.',
    );
  });

  it('falls back to the selected environment only when not required', () => {
    expect(resolveEnvironment(plugins, undefined, 'demo/production', false).production).toBe(true);
    expect(() => resolveEnvironment(plugins, undefined, 'demo/production', true)).toThrow(
      /"environment" is required/,
    );
    expect(() => resolveEnvironment(plugins, undefined, null, false)).toThrow(/No environment/);
  });
});

describe('parseJobId', () => {
  it('accepts positive whole numbers and digit strings', () => {
    expect(parseJobId(12)).toBe(12);
    expect(parseJobId(' 7 ')).toBe(7);
  });

  it.each([0, -1, 1.5, 'abc', '', undefined, null, {}])('rejects %j', (value) => {
    expect(() => parseJobId(value)).toThrow(/jobId/);
  });
});

describe('tool definitions', () => {
  it('declares write access, a confirm summary and a required environment on write tools', () => {
    const { tools } = setup();
    const writes = tools.filter((x) => x.access === 'write');
    expect(writes.map((x) => x.name).sort()).toEqual(WRITE_TOOLS);
    for (const x of writes) {
      expect(x.confirmSummary, x.name).toBeTypeOf('function');
      expect((x.inputSchema as { required: string[] }).required).toContain('environment');
    }
    for (const x of tools.filter((x) => !WRITE_TOOLS.includes(x.name))) {
      expect(x.access, x.name).toBe('read');
    }
  });

  it('uses valid, unique tool names', () => {
    const names = setup().tools.map((x) => x.name);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(name).toMatch(/^[A-Za-z0-9_.-]{1,64}$/);
  });
});

describe('confirmation summaries', () => {
  const args: Record<string, object> = {
    trigger_job: { jobId: 2 },
    pause_job: { jobId: 2 },
    resume_job: { jobId: 3 },
    delete_job: { jobId: 2 },
    update_job_schedule: { jobId: 2, cron: '*/5 * * * *' },
  };

  it.each(Object.keys(args))('%s names the environment and the job', async (name) => {
    const { summary } = setup();
    const text = await summary(name, { environment: 'demo/production', ...args[name] });
    expect(text).toContain('Demo / Production (PRODUCTION)');
    expect(text).toMatch(/"Job [23]" \(#[23]\)/);
  });

  it('create_job names the environment and the new job', async () => {
    const { summary } = setup();
    const text = await summary('create_job', {
      environment: 'demo/staging',
      name: 'Cleanup',
      jobType: 'Files.Clean',
      cron: '0 4 * * *',
    });
    expect(text).toBe(
      'Create job "Cleanup" (Files.Clean) on Demo / Staging with schedule "0 4 * * *"?',
    );
  });

  it('falls back to the job id when the API is slow', async () => {
    const { summary, api } = setup();
    api.getJob.mockImplementationOnce(() => new Promise(() => undefined));
    const text = await summary('pause_job', { environment: 'demo/staging', jobId: 2 });
    expect(text).toBe('Pause job #2 on Demo / Staging?');
  });

  it('describes an invalid request instead of a raw dump', async () => {
    const { summary } = setup();
    expect(await summary('pause_job', { jobId: 2 })).toMatch(
      /^The request is invalid and will fail: "environment" is required/,
    );
    expect(
      await summary('update_job_schedule', { environment: 'qa', jobId: 2, cron: 'x' }),
    ).toMatch(/not a valid cron/);
  });
});

describe('write tools', () => {
  it('refuse to run without an environment even when one is selected', async () => {
    const { call, api } = setup();
    for (const name of WRITE_TOOLS) {
      await expect(call(name, { jobId: 1 }), name).rejects.toThrow(/"environment" is required/);
    }
    expect(api.getJob).not.toHaveBeenCalled();
  });

  it('pause_job goes through the app pause and refreshes the list', async () => {
    const { call, api, deps } = setup();
    const result = await call('pause_job', { environment: 'demo/staging', jobId: 1 });
    expect(api.pauseJob).toHaveBeenCalledWith(
      { pluginId: 'demo', envId: 'staging' },
      expect.objectContaining({ jobId: 1, cronExpression: '0 2 * * *' }),
    );
    expect(deps.refresh).toHaveBeenCalledWith({ pluginId: 'demo', envId: 'staging' });
    expect(result).toContain('Paused job "Job 1" (#1) on Demo / Staging');
  });

  it('pause_job leaves an already paused job alone', async () => {
    const { call, api } = setup();
    expect(await call('pause_job', { environment: 'demo/staging', jobId: 3 })).toMatch(
      /already paused/,
    );
    expect(api.pauseJob).not.toHaveBeenCalled();
  });

  it('resume_job restores the original cron, or explains what to do without one', async () => {
    const { call, api } = setup([
      job(3, { cronExpression: PAUSED_CRON }),
      job(4, { cronExpression: PAUSED_CRON }),
    ]);
    expect(await call('resume_job', { environment: 'demo/staging', jobId: 3 })).toContain(
      'with schedule "0 2 * * *"',
    );
    expect(api.resumeJob).toHaveBeenCalledTimes(1);
    await expect(call('resume_job', { environment: 'demo/staging', jobId: 4 })).rejects.toThrow(
      /update_job_schedule/,
    );
    expect(api.resumeJob).toHaveBeenCalledTimes(1);
  });

  it('update_job_schedule keeps data and metadata', async () => {
    const { call, api } = setup();
    await call('update_job_schedule', {
      environment: 'demo/staging',
      jobId: 1,
      cron: '*/10  * * * *',
      timeZone: 'Europe/Prague',
    });
    expect(api.updateJob).toHaveBeenCalledWith({ pluginId: 'demo', envId: 'staging' }, 1, {
      displayName: 'Job 1',
      jobType: 'Billing.Export',
      cronExpression: '*/10 * * * *',
      timeZoneId: 'Europe/Prague',
      data: job(1).data,
      metadata: job(1).metadata,
    });
  });

  it('update_job_schedule keeps a paused job paused with the new original cron', async () => {
    const { call, api } = setup();
    await call('update_job_schedule', { environment: 'demo/staging', jobId: 3, cron: '0 6 * * 1' });
    expect(api.updateJob).not.toHaveBeenCalled();
    expect(api.pauseJob).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ jobId: 3, cronExpression: '0 6 * * 1' }),
    );
  });

  it('update_job_schedule rejects invalid crons and the pause marker', async () => {
    const { call, api } = setup();
    const env = { environment: 'demo/staging', jobId: 1 };
    await expect(call('update_job_schedule', { ...env, cron: '61 * * * *' })).rejects.toThrow(
      /not a valid cron/,
    );
    await expect(call('update_job_schedule', { ...env, cron: PAUSED_CRON })).rejects.toThrow(
      /pause_job/,
    );
    expect(api.updateJob).not.toHaveBeenCalled();
  });

  it('create_job validates and sends the payload', async () => {
    const { call, api } = setup();
    await call('create_job', {
      environment: 'other/qa',
      name: 'Cleanup',
      jobType: 'Files.Clean',
      cron: '0 4 * * *',
      data: [{ name: 'Path', value: '/tmp' }],
      metadata: [{ name: 'RetryAttempts', value: '0' }],
    });
    expect(api.createJob).toHaveBeenCalledWith(
      { pluginId: 'other', envId: 'qa' },
      {
        displayName: 'Cleanup',
        jobType: 'Files.Clean',
        cronExpression: '0 4 * * *',
        timeZoneId: 'UTC',
        data: [{ name: 'Path', value: '/tmp', jobDataType: 'post' }],
        metadata: [{ name: 'RetryAttempts', value: '0' }],
      },
    );
    await expect(
      call('create_job', {
        environment: 'other/qa',
        name: 'X',
        jobType: 'Y',
        cron: '* * * * *',
        data: [{ name: 'a', value: 'b', method: 'put' }],
      }),
    ).rejects.toThrow(/"get" or "post"/);
  });

  it('trigger_job and delete_job check the job exists first', async () => {
    const { call, api } = setup();
    await expect(call('trigger_job', { environment: 'demo/staging', jobId: 99 })).rejects.toThrow(
      /not found/,
    );
    expect(api.triggerJob).not.toHaveBeenCalled();
    await call('delete_job', { environment: 'demo/staging', jobId: 2 });
    expect(api.deleteJob).toHaveBeenCalledWith({ pluginId: 'demo', envId: 'staging' }, 2);
  });
});

describe('read tools', () => {
  it('list_environments marks the active one', async () => {
    const result = (await setup().call('list_environments', {})) as {
      active: string;
      environments: { id: string; production: boolean }[];
    };
    expect(result.active).toBe('demo/staging');
    expect(result.environments).toHaveLength(4);
    expect(result.environments[1]).toEqual({
      id: 'demo/production',
      plugin: 'Demo',
      name: 'Production',
      production: true,
    });
  });

  it('list_jobs uses the selected environment by default and pages', async () => {
    const many = Array.from({ length: 120 }, (_, i) => job(i + 1));
    const { call, api } = setup(many);
    type Result = {
      environment: string;
      items: { id: number }[];
      total: number;
      next_cursor: string | null;
    };
    const first = (await call('list_jobs', {})) as Result;
    expect(api.listJobs).toHaveBeenCalledWith({ pluginId: 'demo', envId: 'staging' });
    expect(first.environment).toBe('demo/staging');
    expect(first.items).toHaveLength(50);
    expect(first.total).toBe(120);
    expect(first.next_cursor).toBe('50');
    const last = (await call('list_jobs', { cursor: '100', limit: 50 })) as Result;
    expect(last.items.map((j) => j.id)).toEqual(many.slice(100).map((j) => j.jobId));
    expect(last.next_cursor).toBeNull();
    await expect(call('list_jobs', { cursor: 'abc' })).rejects.toThrow(/Invalid cursor/);
  });

  it('list_jobs filters by text and paused state and returns compact summaries', async () => {
    const { call } = setup();
    const paused = (await call('list_jobs', { environment: 'demo/production', paused: true })) as {
      items: object[];
    };
    expect(paused.items).toEqual([
      {
        id: 3,
        name: 'Job 3',
        type: 'Billing.Export',
        cron: PAUSED_CRON,
        schedule: 'paused',
        timeZone: 'UTC',
        paused: true,
        next: null,
        last: '2026-12-01T02:00:00.000Z',
      },
    ]);
    const mail = (await call('list_jobs', { filter: 'mail' })) as {
      items: { id: number; schedule: string }[];
    };
    expect(mail.items.map((j) => j.id)).toEqual([2]);
    expect(mail.items[0].schedule).toBe('At 02:00');
  });

  it('get_job shows the original cron of a paused job and upcoming runs of an active one', async () => {
    const { call } = setup();
    const paused = (await call('get_job', { jobId: 3 })) as { job: Record<string, unknown> };
    expect(paused.job.originalCron).toBe('0 2 * * *');
    expect(paused.job.upcoming).toEqual([]);
    const active = (await call('get_job', { jobId: '1' })) as { job: Record<string, unknown> };
    expect(active.job).not.toHaveProperty('originalCron');
    expect(active.job.upcoming).toHaveLength(5);
    expect(active.job.data).toEqual([{ name: 'Url', value: '/export', method: 'post' }]);
  });

  it('get_catalog lists documented and used metadata keys', async () => {
    const { call } = setup([
      job(1, {
        metadata: [
          { name: '_originalCron', value: 'x' },
          { name: 'RetryAttempts', value: '1' },
        ],
      }),
    ]);
    const result = (await call('get_catalog', {})) as { items: object[] };
    expect(result.items).toEqual([
      { name: 'RetryAttempts', description: 'Retries.', valueType: 'int', jobs: 1 },
    ]);
    await expect(call('get_catalog', { section: 'nope' })).rejects.toThrow(/section/);
  });
});

describe('secrets', () => {
  it('never returns plugin URLs, headers or auth settings', async () => {
    const { call } = setup();
    const outputs = [
      await call('list_environments', {}),
      await call('list_jobs', { environment: 'demo/production' }),
      await call('get_job', { environment: 'demo/production', jobId: 1 }),
      await call('get_catalog', { environment: 'demo/production', section: 'types' }),
    ].map((value) => JSON.stringify(value));
    for (const output of outputs) {
      expect(output).not.toContain(SECRET_HEADER);
      expect(output).not.toContain('X-Api-Key');
      expect(output).not.toContain('X-Tenant-Token');
      expect(output).not.toContain('http');
    }
  });
});
