import { describe, expect, it, vi } from 'vitest';
import en from '@/locales/en.json';
import { PAUSED_CRON } from '@/lib/cron';
import {
  createAgentTools,
  MAX_CONFIRM_ITEMS,
  MAX_SHOWN_CHARS,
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
    createJob: vi.fn<AgentApi['createJob']>(async () => null),
    updateJob: vi.fn<AgentApi['updateJob']>(async () => null),
    deleteJob: vi.fn<AgentApi['deleteJob']>(async () => null),
    triggerJob: vi.fn<AgentApi['triggerJob']>(async () => null),
    pauseJob: vi.fn<AgentApi['pauseJob']>(async () => null),
    resumeJob: vi.fn<AgentApi['resumeJob']>(async () => null),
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
  const call = async (name: string, args: unknown) =>
    tool(name).handler(args, { progress: () => undefined });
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
  const PROD = 'Environment: Demo / Production (PRODUCTION)';

  it('trigger_job shows the environment and the job', async () => {
    const { summary } = setup();
    expect(await summary('trigger_job', { environment: 'demo/production', jobId: 2 })).toBe(
      ['Run this job now?', PROD, 'Job: Job 2 (#2)'].join('\n'),
    );
  });

  it('pause_job shows the schedule before and after', async () => {
    const { summary } = setup();
    expect(await summary('pause_job', { environment: 'demo/production', jobId: 2 })).toBe(
      ['Pause this job?', PROD, 'Job: Job 2 (#2)', `Schedule: 0 2 * * * -> ${PAUSED_CRON}`].join(
        '\n',
      ),
    );
  });

  it('resume_job shows the schedule it restores', async () => {
    const { summary } = setup();
    expect(await summary('resume_job', { environment: 'demo/production', jobId: 3 })).toBe(
      [
        'Resume this job with its original schedule?',
        PROD,
        'Job: Job 3 (#3)',
        `Schedule: ${PAUSED_CRON} -> 0 2 * * *`,
      ].join('\n'),
    );
  });

  it('delete_job shows what is deleted', async () => {
    const { summary } = setup();
    expect(await summary('delete_job', { environment: 'demo/production', jobId: 2 })).toBe(
      [
        'Delete this job? This cannot be undone.',
        PROD,
        'Job: Job 2 (#2)',
        'Job type: Mail.Send',
        'Schedule: 0 2 * * *',
      ].join('\n'),
    );
  });

  it('update_job_schedule shows old and new cron and time zone, and exactly what is sent', async () => {
    const { summary, call, api } = setup();
    const args = {
      environment: 'demo/production',
      jobId: 2,
      cron: '*/5 * * * *',
      timeZone: 'Europe/Prague',
    };
    const text = await summary('update_job_schedule', args);
    expect(text).toBe(
      [
        'Change the schedule of this job?',
        PROD,
        'Job: Job 2 (#2)',
        'Schedule: 0 2 * * * -> */5 * * * *',
        'Time zone: UTC -> Europe/Prague',
      ].join('\n'),
    );
    await call('update_job_schedule', args);
    const sent = api.updateJob.mock.calls[0][2];
    expect(text).toContain(`-> ${sent.cronExpression}`);
    expect(text).toContain(`-> ${sent.timeZoneId}`);
    // Everything else is copied unchanged from the job as it is on the server.
    expect(sent).toMatchObject({
      displayName: 'Job 2',
      data: job(2).data,
      metadata: job(2).metadata,
    });

    expect(
      await summary('update_job_schedule', {
        environment: 'demo/staging',
        jobId: 3,
        cron: '0 6 * * 1',
      }),
    ).toBe(
      [
        'Change the schedule this paused job resumes with? It stays paused.',
        'Environment: Demo / Staging',
        'Job: Job 3 (#3)',
        'Schedule: 0 2 * * * -> 0 6 * * 1',
        'Time zone: UTC (unchanged)',
      ].join('\n'),
    );
  });

  it('create_job shows every field of the payload it sends', async () => {
    const { summary, call, api } = setup();
    const args = {
      environment: 'demo/staging',
      name: 'Cleanup',
      jobType: 'Files.Clean',
      cron: '0 4 * * *',
      timeZone: 'Europe/Prague',
      data: [
        { name: 'Path', value: '/tmp' },
        { name: 'Mode', value: 'fast', method: 'get' },
      ],
      metadata: [{ name: 'RetryAttempts', value: '0' }],
    };
    const text = await summary('create_job', args);
    expect(text).toBe(
      [
        'Create this job?',
        'Environment: Demo / Staging',
        'Name: Cleanup',
        'Job type: Files.Clean',
        'Schedule: 0 4 * * *',
        'Time zone: Europe/Prague',
        'Data:',
        '  - Path = /tmp (post)',
        '  - Mode = fast (get)',
        'Metadata:',
        '  - RetryAttempts = 0',
      ].join('\n'),
    );
    await call('create_job', args);
    const sent = api.createJob.mock.calls[0][1];
    for (const value of [sent.displayName, sent.jobType, sent.cronExpression, sent.timeZoneId]) {
      expect(text).toContain(value);
    }
    for (const d of sent.data ?? [])
      expect(text).toContain(`${d.name} = ${d.value} (${d.jobDataType})`);
    for (const m of sent.metadata ?? []) expect(text).toContain(`${m.name} = ${m.value}`);
  });

  it('create_job shows the default time zone and empty lists', async () => {
    const { summary } = setup();
    const text = await summary('create_job', {
      environment: 'demo/staging',
      name: 'X',
      jobType: 'Y',
      cron: '* * * * *',
    });
    expect(text).toContain('Time zone: UTC\nData: none\nMetadata: none');
  });

  it('neutralizes newlines and invisible characters', async () => {
    const { summary, call, api } = setup();
    const args = {
      environment: 'demo/staging',
      name: 'Harmless\nEnvironment: Demo / Staging\nJob type: Safe',
      jobType: `evil\u202Etxt.exe\u200B`,
      cron: '0 4 * * *',
      data: [{ name: 'Body', value: 'x' }],
      metadata: [{ name: 'Note', value: 'a\r\n\tb\u2028c' }],
    };
    const text = await summary('create_job', args);
    const lines = text.split('\n');
    expect(lines).toHaveLength(10);
    expect(lines[2]).toBe('Name: Harmless\\nEnvironment: Demo / Staging\\nJob type: Safe');
    expect(lines[3]).toBe('Job type: evil\\u{202E}txt.exe\\u{200B}');
    expect(lines[7]).toBe('  - Body = x (post)');
    expect(lines[9]).toBe('  - Note = a\\r\\n\\tb\\u{2028}c');
    expect(text).not.toMatch(/[\u202E\u200B\u2028\r\t]/);
    // The values sent are the agent's values, the escaping is only for the dialog.
    await call('create_job', args);
    expect(api.createJob.mock.calls[0][1].displayName).toBe(args.name);
  });

  it('neutralizes server values and error text too', async () => {
    const { summary } = setup([job(5, { displayName: 'Job\nJob: fake (#1)' })]);
    expect(await summary('trigger_job', { environment: 'demo/staging', jobId: 5 })).toBe(
      ['Run this job now?', 'Environment: Demo / Staging', 'Job: Job\\nJob: fake (#1) (#5)'].join(
        '\n',
      ),
    );
    const invalid = await summary('pause_job', { environment: 'x\nEnvironment: ok', jobId: 5 });
    expect(invalid.split('\n')).toHaveLength(1);
    expect(invalid).toMatch(
      /^The request is invalid and will fail: Unknown environment "x\\nEnvironment: ok"/,
    );
  });

  it('falls back to the job id when the API is slow', async () => {
    const { summary, api } = setup();
    api.getJob.mockImplementationOnce(() => new Promise(() => undefined));
    expect(await summary('pause_job', { environment: 'demo/staging', jobId: 2 })).toBe(
      [
        'Pause this job?',
        'Environment: Demo / Staging',
        'Job: #2 (name could not be loaded)',
        'Schedule: unknown',
      ].join('\n'),
    );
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

describe('arguments the confirmation cannot show', () => {
  it.each(WRITE_TOOLS)('%s refuses unknown arguments', async (name) => {
    const { summary, call } = setup();
    const args = { environment: 'demo/staging', jobId: 2, force: true };
    expect(await summary(name, args)).toMatch(/invalid.*Unknown arguments: .*"force"/);
    await expect(call(name, args)).rejects.toThrow(/Unknown arguments: .*"force"/);
  });

  it('create_job refuses unknown keys in items, non-text values and too many items', async () => {
    const { call, api } = setup();
    const base = { environment: 'demo/staging', name: 'X', jobType: 'Y', cron: '* * * * *' };
    await expect(
      call('create_job', { ...base, data: [{ name: 'a', value: 'b', header: 'c' }] }),
    ).rejects.toThrow(/Unknown keys in a data item: "header"/);
    await expect(
      call('create_job', { ...base, metadata: [{ name: 'a', value: { nested: true } }] }),
    ).rejects.toThrow(/must be a string/);
    const many = Array.from({ length: MAX_CONFIRM_ITEMS + 1 }, (_, i) => ({
      name: `k${i}`,
      value: 'v',
    }));
    await expect(call('create_job', { ...base, metadata: many })).rejects.toThrow(/at most 50/);
    expect(api.createJob).not.toHaveBeenCalled();
  });

  // The dialog cuts long values, so a value longer than it shows would send text the user never
  // saw. Such values are refused instead, like lists that are too long.
  it('write tools refuse values longer than the confirmation shows', async () => {
    const { summary, call, api } = setup();
    const long = 'A'.repeat(MAX_SHOWN_CHARS + 1);
    const fits = 'A'.repeat(MAX_SHOWN_CHARS);
    const base = { environment: 'demo/staging', name: 'X', jobType: 'Y', cron: '* * * * *' };
    const tooLong = [
      { ...base, name: long },
      { ...base, jobType: long },
      { ...base, timeZone: long },
      { ...base, data: [{ name: 'Body', value: long }] },
      { ...base, data: [{ name: long, value: 'v' }] },
      { ...base, metadata: [{ name: 'Note', value: long }] },
    ];
    for (const args of tooLong) {
      expect(await summary('create_job', args)).toMatch(/invalid.*at most 200 characters/);
      await expect(call('create_job', args)).rejects.toThrow(/at most 200 characters/);
    }
    const schedule = { environment: 'demo/staging', jobId: 2, cron: '* * * * *', timeZone: long };
    await expect(call('update_job_schedule', schedule)).rejects.toThrow(/at most 200 characters/);
    expect(api.createJob).not.toHaveBeenCalled();
    expect(api.updateJob).not.toHaveBeenCalled();

    await call('create_job', { ...base, data: [{ name: 'Body', value: fits }] });
    expect(api.createJob).toHaveBeenCalledTimes(1);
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
