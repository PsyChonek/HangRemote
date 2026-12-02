// Tools for AI agents (MCP, through tauri-plugin-agent-bridge). Everything here is pure: the HTTP
// calls, the plugin list and the UI refresh come in through AgentToolDeps, so the tools can be
// tested without Tauri. useAgentBridge.ts wires them to the app and registers them.
import { paginate, pageArgsProperties, type ToolDefinition } from 'tauri-plugin-agent-bridge-api';
import { PAUSED_CRON, describeCron, isValidCron, previewCron } from '@/lib/cron';
import { dataCatalog, jobTypeCatalog, metadataCatalog } from '@/lib/catalog';
import { parseApiDate } from '@/lib/format';
import type {
  ApiTarget,
  CreateJobPayload,
  JobDataItem,
  MetadataItem,
  MetadataOption,
  Plugin,
  RecurringJob,
} from '@/types';

export interface AgentApi {
  listJobs(target: ApiTarget): Promise<RecurringJob[]>;
  getJob(target: ApiTarget, jobId: number): Promise<RecurringJob>;
  metadataOptions(target: ApiTarget): Promise<MetadataOption[]>;
  createJob(target: ApiTarget, payload: CreateJobPayload): Promise<unknown>;
  updateJob(target: ApiTarget, jobId: number, payload: CreateJobPayload): Promise<unknown>;
  deleteJob(target: ApiTarget, jobId: number): Promise<unknown>;
  triggerJob(target: ApiTarget, jobId: number): Promise<unknown>;
  /** The app's pause: cron 0 0 31 2 * with the previous cron kept in _originalCron. */
  pauseJob(target: ApiTarget, job: RecurringJob): Promise<unknown>;
  resumeJob(target: ApiTarget, job: RecurringJob): Promise<unknown>;
}

export interface AgentToolDeps {
  /** Configured plugins, loaded if the app has not loaded them yet. */
  plugins(): Promise<Plugin[]>;
  /** "plugin/env" selected in the app, or null. */
  activeEnvironment(): string | null;
  api: AgentApi;
  /** Cron to restore when resuming, from _originalCron or the local fallback. */
  originalCron(job: RecurringJob, environmentId: string): string | null;
  /** Reloads the job list in the UI when the target is the environment on screen. */
  refresh(target: ApiTarget): Promise<void>;
  /** i18n for the confirmation text the user reads. Results for the agent stay in English. */
  t(key: string, params?: Record<string, unknown>): string;
  /** How long a confirmation summary waits for the job name. The plugin gives up after 5 s. */
  summaryLookupMs?: number;
}

export interface ResolvedEnvironment {
  /** "plugin/env", the id the tools accept. */
  id: string;
  target: ApiTarget;
  /** Environment name alone, for example "Production". */
  name: string;
  /** "Plugin / Environment" for messages. */
  label: string;
  production: boolean;
}

export interface JobSummary {
  id: number;
  name: string;
  type: string;
  cron: string | null;
  /** English description of the cron, "paused" for paused jobs. */
  schedule: string | null;
  timeZone: string | null;
  paused: boolean;
  /** ISO 8601 UTC. */
  next: string | null;
  last: string | null;
}

type Args = Record<string, unknown>;
type Tool = ToolDefinition<unknown>;

// ---- Arguments ------------------------------------------------------------------------------

function asArgs(value: unknown): Args {
  if (value === undefined || value === null) return {};
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Arguments must be a JSON object.');
  }
  return value as Args;
}

function optionalString(args: Args, name: string): string | undefined {
  const value = args[name];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') throw new Error(`"${name}" must be a string.`);
  return value.trim() || undefined;
}

function requiredString(args: Args, name: string): string {
  const value = optionalString(args, name);
  if (value === undefined) throw new Error(`"${name}" is required.`);
  return value;
}

function optionalBoolean(args: Args, name: string): boolean | undefined {
  const value = args[name];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'boolean') throw new Error(`"${name}" must be true or false.`);
  return value;
}

export function parseJobId(value: unknown): number {
  const id = typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : value;
  if (typeof id !== 'number' || !Number.isInteger(id) || id < 1) {
    throw new Error('"jobId" must be a positive whole number, the "id" from list_jobs.');
  }
  return id;
}

function parsePageArgs(args: Args): { cursor?: string; limit?: number } {
  const limit = args.limit;
  if (limit !== undefined && limit !== null && typeof limit !== 'number') {
    throw new Error('"limit" must be a number.');
  }
  return { cursor: optionalString(args, 'cursor'), limit: limit ?? undefined };
}

export function parseCronArg(args: Args, name = 'cron'): string {
  const cron = shown(requiredString(args, name).replace(/\s+/g, ' '), name);
  if (cron === PAUSED_CRON) {
    throw new Error(`"${PAUSED_CRON}" is the pause marker. Use pause_job to pause a job.`);
  }
  if (!isValidCron(cron)) {
    throw new Error(
      `"${cron}" is not a valid cron expression. Use 5 fields (minute hour day month weekday) or 6 with seconds first.`,
    );
  }
  return cron;
}

/**
 * Refuses arguments the tool does not know. Write tools show every argument in the confirmation,
 * so anything they could not show must not be accepted either.
 */
function rejectUnknown(args: Args, allowed: string[], where = 'arguments'): void {
  const unknown = Object.keys(args).filter((key) => !allowed.includes(key));
  if (unknown.length) {
    throw new Error(
      `Unknown ${where}: ${unknown.map((key) => JSON.stringify(key)).join(', ')}. Allowed: ${allowed.join(', ')}.`,
    );
  }
}

function scalarString(item: Args, name: string, where: string): string {
  const value = item[name];
  if (typeof value === 'string') return shown(value, `${where}.${name}`);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  throw new Error(`"${where}.${name}" must be a string.`);
}

/**
 * A value a write tool sends. The confirmation cuts values after MAX_SHOWN_CHARS, so a longer one
 * would send text the user never saw: it is refused, like a list with too many items.
 */
function shown<T extends string | undefined>(value: T, name: string): T {
  const length = value === undefined ? 0 : Array.from(value).length;
  if (length > MAX_SHOWN_CHARS) {
    throw new Error(
      `"${name}" is ${length} characters, at most ${MAX_SHOWN_CHARS} characters are allowed so the user can read the whole value before confirming.`,
    );
  }
  return value;
}

/** Most items a confirmation lists. Larger requests are refused instead of shown partially. */
export const MAX_CONFIRM_ITEMS = 50;

function itemArray(value: unknown, name: string): Args[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new Error(`"${name}" must be an array.`);
  if (value.length > MAX_CONFIRM_ITEMS) {
    throw new Error(
      `"${name}" has ${value.length} items, at most ${MAX_CONFIRM_ITEMS} are allowed.`,
    );
  }
  return value.map(asArgs);
}

function parseDataItems(value: unknown): JobDataItem[] {
  return itemArray(value, 'data').map((item) => {
    rejectUnknown(item, ['name', 'value', 'method'], 'keys in a data item');
    const method = optionalString(item, 'method') ?? 'post';
    if (method !== 'get' && method !== 'post') {
      throw new Error('"data[].method" must be "get" or "post".');
    }
    return {
      name: shown(requiredString(item, 'name'), 'data[].name'),
      value: scalarString(item, 'value', 'data[]'),
      jobDataType: method,
    };
  });
}

function parseMetadataItems(value: unknown): MetadataItem[] {
  return itemArray(value, 'metadata').map((item) => {
    rejectUnknown(item, ['name', 'value'], 'keys in a metadata item');
    return {
      name: shown(requiredString(item, 'name'), 'metadata[].name'),
      value: scalarString(item, 'value', 'metadata[]'),
    };
  });
}

// ---- Confirmation text ----------------------------------------------------------------------

/** Characters of one value a confirmation shows before it cuts the rest. */
export const MAX_SHOWN_CHARS = 200;

// Control, format (bidi overrides, zero-width) and line/paragraph separator characters.
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
const ESCAPES: Record<string, string> = { '\n': '\\n', '\r': '\\r', '\t': '\\t' };

/**
 * Shows a value from the agent or the server on one line: invisible characters become visible
 * escapes (\n, \u{202E}), so a value cannot fake extra lines or reorder text, and long values are
 * cut with the number of hidden characters.
 */
export function displayValue(
  value: string,
  more: (hidden: number) => string,
  max = MAX_SHOWN_CHARS,
): string {
  const chars = Array.from(value);
  const shown = chars
    .slice(0, max)
    .map((ch) =>
      INVISIBLE.test(ch)
        ? (ESCAPES[ch] ?? `\\u{${ch.codePointAt(0)!.toString(16).toUpperCase()}}`)
        : ch,
    )
    .join('');
  return chars.length > max ? `${shown}... ${more(chars.length - max)}` : shown;
}

/** One labelled value per line; lists get one indented line per item. */
export type SummaryField = [label: string, value: string | string[]];

export function renderSummary(title: string, fields: SummaryField[], none: string): string {
  const lines = fields.map(([label, value]) => {
    if (!Array.isArray(value)) return `${label}: ${value}`;
    if (!value.length) return `${label}: ${none}`;
    return [`${label}:`, ...value.map((item) => `  - ${item}`)].join('\n');
  });
  return [title, ...lines].join('\n');
}

// ---- Environments ---------------------------------------------------------------------------

function environments(plugins: Plugin[]): ResolvedEnvironment[] {
  return plugins.flatMap((plugin) =>
    plugin.environments.map((env) => ({
      id: `${plugin.id}/${env.id}`,
      target: { pluginId: plugin.id, envId: env.id },
      name: env.name,
      label: `${plugin.name} / ${env.name}`,
      production: Boolean(env.production),
    })),
  );
}

/**
 * Finds the environment a tool call is about. Accepts the "plugin/env" id from list_environments,
 * or a bare environment id when only one plugin has it. Without a value, read tools use the
 * environment selected in the app; write tools (`required`) refuse, so an agent never changes
 * whatever the user happens to have on screen.
 */
export function resolveEnvironment(
  plugins: Plugin[],
  value: string | undefined,
  activeId: string | null,
  required: boolean,
): ResolvedEnvironment {
  const all = environments(plugins);
  const known = () =>
    all.length
      ? `Known environments: ${all.map((e) => e.id).join(', ')}.`
      : 'No environments are configured in HangRemote.';

  if (value === undefined) {
    if (required) {
      throw new Error(
        `"environment" is required for this tool. Call list_environments and pass an id. ${known()}`,
      );
    }
    const active = all.find((e) => e.id === activeId);
    if (!active) {
      throw new Error(`No environment is selected in the app. Pass "environment". ${known()}`);
    }
    return active;
  }

  const exact = all.find((e) => e.id === value);
  if (exact) return exact;
  if (!value.includes('/')) {
    const matches = all.filter((e) => e.target.envId === value);
    if (matches.length === 1) return matches[0];
    if (matches.length > 1) {
      throw new Error(
        `"${value}" exists in several plugins: ${matches.map((e) => e.id).join(', ')}. Pass the full id.`,
      );
    }
  }
  throw new Error(`Unknown environment "${value}". ${known()}`);
}

export function listEnvironments(plugins: Plugin[], activeId: string | null) {
  const all = environments(plugins);
  return {
    active: all.some((e) => e.id === activeId) ? activeId : null,
    environments: plugins.flatMap((plugin) =>
      plugin.environments.map((env) => ({
        id: `${plugin.id}/${env.id}`,
        plugin: plugin.name,
        name: env.name,
        production: Boolean(env.production),
      })),
    ),
  };
}

// ---- Jobs -----------------------------------------------------------------------------------

function isoDate(value: string | undefined | null): string | null {
  return parseApiDate(value)?.toISOString() ?? null;
}

export function isPaused(job: RecurringJob): boolean {
  return job.cronExpression === PAUSED_CRON;
}

export function summarizeJob(job: RecurringJob): JobSummary {
  const paused = isPaused(job);
  const cron = job.cronExpression ?? null;
  return {
    id: job.jobId,
    name: job.displayName,
    type: job.jobType,
    cron,
    schedule: paused ? 'paused' : cron && describeCron(cron, 'en'),
    timeZone: job.timeZoneId ?? null,
    paused,
    next: paused ? null : isoDate(job.nextExecution),
    last: isoDate(job.lastExecution),
  };
}

export function jobDetail(job: RecurringJob, originalCron: string | null, from?: Date) {
  const summary = summarizeJob(job);
  const upcoming =
    summary.paused || !summary.cron ? [] : previewCron(summary.cron, job.timeZoneId, 5, from).runs;
  return {
    ...summary,
    ...(summary.paused ? { originalCron } : {}),
    upcoming: upcoming.map((d) => d.toISOString()),
    data: (job.data ?? []).map((d) => ({ name: d.name, value: d.value, method: d.jobDataType })),
    metadata: (job.metadata ?? []).map((m) => ({ name: m.name, value: m.value })),
  };
}

/** Same matching as the search box on the jobs screen: name, type or id. */
export function filterJobs(jobs: RecurringJob[], filter?: string, paused?: boolean) {
  const query = filter?.toLowerCase();
  return jobs.filter(
    (job) =>
      (paused === undefined || isPaused(job) === paused) &&
      (!query ||
        [job.displayName, job.jobType, String(job.jobId)].some((v) =>
          (v ?? '').toLowerCase().includes(query),
        )),
  );
}

function jobLabel(job: Pick<RecurringJob, 'jobId' | 'displayName'>): string {
  return job.displayName ? `"${job.displayName}" (#${job.jobId})` : `#${job.jobId}`;
}

function withoutEmpty<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== null && v !== undefined && v !== ''),
  ) as Partial<T>;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// ---- Tools ----------------------------------------------------------------------------------

const environmentRead = {
  type: 'string',
  description:
    'Environment id from list_environments, for example "demo/staging". Defaults to the environment selected in the app.',
};

const environmentWrite = {
  type: 'string',
  description:
    'Environment id from list_environments, for example "demo/staging". Required: write tools never fall back to the environment selected in the app.',
};

const jobIdProperty = {
  type: 'integer',
  minimum: 1,
  description: 'Job id, the "id" field from list_jobs.',
};

const cronProperty = {
  type: 'string',
  description:
    'Cron expression: 5 fields (minute hour day month weekday) or 6 with seconds first (Hangfire syntax).',
};

const timeZoneProperty = {
  type: 'string',
  description:
    'Windows ("Central Europe Standard Time") or IANA ("Europe/Prague") time zone id the cron runs in.',
};

export function createAgentTools(deps: AgentToolDeps): Tool[] {
  const { api, t } = deps;
  const lookupMs = deps.summaryLookupMs ?? 3000;

  async function environmentFor(args: Args, required: boolean) {
    return resolveEnvironment(
      await deps.plugins(),
      optionalString(args, 'environment'),
      deps.activeEnvironment(),
      required,
    );
  }

  const show = (value: string) =>
    displayValue(value, (hidden) => t('agent.confirm.more', { n: hidden }));
  const unknown = () => t('agent.confirm.unknown');

  function envField(env: ResolvedEnvironment): SummaryField {
    const label = show(env.label);
    return [
      t('agent.confirm.field.environment'),
      env.production ? `${label} (${t('agent.confirm.production')})` : label,
    ];
  }

  /** The job as it is now, for the confirmation. null when the API is slow or fails. */
  async function lookupJob(env: ResolvedEnvironment, jobId: number) {
    try {
      return await withTimeout(api.getJob(env.target, jobId), lookupMs);
    } catch {
      return null;
    }
  }

  function jobField(jobId: number, job: RecurringJob | null): SummaryField {
    return [
      t('agent.confirm.field.job'),
      job?.displayName
        ? `${show(job.displayName)} (#${jobId})`
        : t('agent.confirm.jobUnknown', { id: jobId }),
    ];
  }

  function refresh(env: ResolvedEnvironment) {
    // The agent gets its answer without waiting for the UI list to reload.
    void deps.refresh(env.target).catch(() => undefined);
  }

  /**
   * A write tool: environment is required and the user confirms first. `parse` turns the
   * arguments into exactly what `run` sends, and `summary` shows all of it, so what the user
   * approves is what runs. Unknown arguments are refused. The plugin cannot reject a call before
   * asking, so an invalid request is shown as such and the handler then fails with the same error.
   */
  function writeTool<P>(spec: {
    name: string;
    description: string;
    properties: Record<string, unknown>;
    required: string[];
    parse(args: Args): P;
    summary(env: ResolvedEnvironment, plan: P): Promise<string>;
    run(env: ResolvedEnvironment, plan: P): Promise<string>;
  }): Tool {
    const allowed = ['environment', ...Object.keys(spec.properties)];
    const prepare = async (raw: unknown) => {
      const args = asArgs(raw);
      const env = await environmentFor(args, true);
      rejectUnknown(args, allowed);
      return { env, plan: spec.parse(args) };
    };
    return {
      name: spec.name,
      description: spec.description,
      access: 'write',
      inputSchema: {
        type: 'object',
        properties: { environment: environmentWrite, ...spec.properties },
        required: ['environment', ...spec.required],
        additionalProperties: false,
      },
      confirmSummary: async (raw) => {
        try {
          const { env, plan } = await prepare(raw);
          return await spec.summary(env, plan);
        } catch (e) {
          return t('agent.confirm.invalid', {
            error: show(e instanceof Error ? e.message : String(e)),
          });
        }
      },
      handler: async (raw) => {
        const { env, plan } = await prepare(raw);
        return spec.run(env, plan);
      },
    };
  }

  const parseJob = (args: Args) => ({ jobId: parseJobId(args.jobId) });

  return [
    {
      name: 'list_environments',
      description:
        'List the environments configured in HangRemote: id (pass it as "environment" to the other tools), plugin, name and whether it is production. "active" is the environment selected in the app.',
      access: 'read',
      inputSchema: { type: 'object', properties: {} },
      handler: async () => listEnvironments(await deps.plugins(), deps.activeEnvironment()),
    },
    {
      name: 'list_jobs',
      description:
        'List recurring jobs of one environment, 50 per page: id, name, type, cron, schedule in words, time zone, paused, next and last run (ISO 8601 UTC). Filter by text in name, type or id, or by paused state. Use get_job for data, metadata and upcoming runs.',
      access: 'read',
      timeoutMs: 60000,
      inputSchema: {
        type: 'object',
        properties: {
          environment: environmentRead,
          filter: {
            type: 'string',
            description: 'Case-insensitive text to find in the job name, type or id.',
          },
          paused: { type: 'boolean', description: 'Only paused (true) or only active (false).' },
          ...pageArgsProperties,
        },
      },
      handler: async (raw) => {
        const args = asArgs(raw);
        const env = await environmentFor(args, false);
        const filter = optionalString(args, 'filter');
        const paused = optionalBoolean(args, 'paused');
        const page = parsePageArgs(args);
        const jobs = filterJobs(await api.listJobs(env.target), filter, paused);
        return {
          environment: env.id,
          ...paginate(jobs.map(summarizeJob), page, { defaultLimit: 50, maxLimit: 200 }),
        };
      },
    },
    {
      name: 'get_job',
      description:
        'Full detail of one job: schedule, next 5 runs, the original cron of a paused job, data (parameters) and metadata.',
      access: 'read',
      inputSchema: {
        type: 'object',
        properties: { environment: environmentRead, jobId: jobIdProperty },
        required: ['jobId'],
      },
      handler: async (raw) => {
        const args = asArgs(raw);
        const env = await environmentFor(args, false);
        const job = await api.getJob(env.target, parseJobId(args.jobId));
        return { environment: env.id, job: jobDetail(job, deps.originalCron(job, env.id)) };
      },
    },
    {
      name: 'get_catalog',
      description:
        'What the jobs of an environment are configured with, like the Catalog screen. section "metadata" (default): metadata keys with their documentation and how many jobs use them. "data": data keys and how many jobs use them. "types": job types with their jobs and keys.',
      access: 'read',
      timeoutMs: 60000,
      inputSchema: {
        type: 'object',
        properties: {
          environment: environmentRead,
          section: { type: 'string', enum: ['metadata', 'data', 'types'] },
          ...pageArgsProperties,
        },
      },
      handler: async (raw) => {
        const args = asArgs(raw);
        const env = await environmentFor(args, false);
        const section = optionalString(args, 'section') ?? 'metadata';
        const page = parsePageArgs(args);
        const jobs = await api.listJobs(env.target);
        let rows: object[];
        if (section === 'metadata') {
          const options = await api.metadataOptions(env.target).catch(() => []);
          rows = metadataCatalog(jobs, options)
            .filter((row) => !row.internal)
            .map((row) =>
              withoutEmpty({
                name: row.name,
                description: row.option?.description,
                valueType: row.option?.valueType,
                default: row.option?.defaultValue,
                example: row.option?.example,
                jobs: row.usages.length,
              }),
            );
        } else if (section === 'data') {
          rows = dataCatalog(jobs).map((row) => ({ name: row.name, jobs: row.usages.length }));
        } else if (section === 'types') {
          rows = jobTypeCatalog(jobs).map((row) => ({
            type: row.jobType,
            jobIds: row.jobs.map((job) => job.jobId),
            dataKeys: row.dataKeys,
            metadataKeys: row.metadataKeys.filter((key) => !key.startsWith('_')),
          }));
        } else {
          throw new Error('"section" must be "metadata", "data" or "types".');
        }
        return { environment: env.id, section, ...paginate(rows, page, { defaultLimit: 100 }) };
      },
    },

    writeTool({
      name: 'trigger_job',
      description:
        'Run a job once now, outside its schedule. The user confirms first. The job runs in the background; check lastExecution with get_job later.',
      properties: { jobId: jobIdProperty },
      required: ['jobId'],
      parse: parseJob,
      summary: async (env, { jobId }) =>
        renderSummary(
          t('agent.confirm.trigger'),
          [envField(env), jobField(jobId, await lookupJob(env, jobId))],
          t('agent.confirm.none'),
        ),
      run: async (env, { jobId }) => {
        const job = await api.getJob(env.target, jobId);
        await api.triggerJob(env.target, job.jobId);
        return `Triggered job ${jobLabel(job)} on ${env.label}.`;
      },
    }),
    writeTool({
      name: 'pause_job',
      description:
        'Pause a job so it never runs until resumed. Uses the app convention: the cron becomes "0 0 31 2 *" and the previous cron is kept in the _originalCron metadata. The user confirms first.',
      properties: { jobId: jobIdProperty },
      required: ['jobId'],
      parse: parseJob,
      summary: async (env, { jobId }) => {
        const job = await lookupJob(env, jobId);
        return renderSummary(
          t('agent.confirm.pause'),
          [
            envField(env),
            jobField(jobId, job),
            [
              t('agent.confirm.field.schedule'),
              job ? `${show(job.cronExpression)} -> ${PAUSED_CRON}` : unknown(),
            ],
          ],
          t('agent.confirm.none'),
        );
      },
      run: async (env, { jobId }) => {
        const job = await api.getJob(env.target, jobId);
        if (isPaused(job)) return `Job ${jobLabel(job)} is already paused.`;
        await api.pauseJob(env.target, job);
        refresh(env);
        return `Paused job ${jobLabel(job)} on ${env.label}. resume_job restores "${job.cronExpression}".`;
      },
    }),
    writeTool({
      name: 'resume_job',
      description:
        'Resume a paused job with the schedule it had before it was paused. The user confirms first.',
      properties: { jobId: jobIdProperty },
      required: ['jobId'],
      parse: parseJob,
      summary: async (env, { jobId }) => {
        const job = await lookupJob(env, jobId);
        const original = job && deps.originalCron(job, env.id);
        return renderSummary(
          t('agent.confirm.resume'),
          [
            envField(env),
            jobField(jobId, job),
            [
              t('agent.confirm.field.schedule'),
              job
                ? `${show(job.cronExpression)} -> ${original ? show(original) : unknown()}`
                : unknown(),
            ],
          ],
          t('agent.confirm.none'),
        );
      },
      run: async (env, { jobId }) => {
        const job = await api.getJob(env.target, jobId);
        if (!isPaused(job)) {
          return `Job ${jobLabel(job)} is not paused, its schedule is "${job.cronExpression}".`;
        }
        const original = deps.originalCron(job, env.id);
        if (!original) {
          throw new Error(
            `The schedule job ${jobLabel(job)} had before the pause is unknown. Set one with update_job_schedule (the job stays paused), then call resume_job.`,
          );
        }
        await api.resumeJob(env.target, job);
        refresh(env);
        return `Resumed job ${jobLabel(job)} on ${env.label} with schedule "${original}".`;
      },
    }),
    writeTool({
      name: 'update_job_schedule',
      description:
        'Change the cron (and optionally the time zone) of a job. A paused job stays paused and resume_job will use the new schedule. The user confirms first.',
      properties: { jobId: jobIdProperty, cron: cronProperty, timeZone: timeZoneProperty },
      required: ['jobId', 'cron'],
      parse: (args) => ({
        jobId: parseJobId(args.jobId),
        cron: parseCronArg(args),
        timeZone: shown(optionalString(args, 'timeZone'), 'timeZone'),
      }),
      summary: async (env, { jobId, cron, timeZone }) => {
        const job = await lookupJob(env, jobId);
        const paused = job !== null && isPaused(job);
        // A paused job keeps the pause cron; the change is to the cron resume_job restores.
        const oldCron = job && (paused ? deps.originalCron(job, env.id) : job.cronExpression);
        const oldZone = job?.timeZoneId;
        return renderSummary(
          t(paused ? 'agent.confirm.schedulePaused' : 'agent.confirm.schedule'),
          [
            envField(env),
            jobField(jobId, job),
            [
              t('agent.confirm.field.schedule'),
              `${oldCron ? show(oldCron) : unknown()} -> ${show(cron)}`,
            ],
            [
              t('agent.confirm.field.timeZone'),
              timeZone === undefined
                ? `${oldZone ? show(oldZone) : unknown()} (${t('agent.confirm.unchanged')})`
                : `${oldZone ? show(oldZone) : unknown()} -> ${show(timeZone)}`,
            ],
          ],
          t('agent.confirm.none'),
        );
      },
      run: async (env, { jobId, cron, timeZone }) => {
        const job = await api.getJob(env.target, jobId);
        const updated = { ...job, cronExpression: cron, timeZoneId: timeZone ?? job.timeZoneId };
        const paused = isPaused(job);
        if (paused) {
          // Pausing the job with the new cron stores it as the one resume_job restores.
          await api.pauseJob(env.target, updated);
        } else {
          await api.updateJob(env.target, job.jobId, {
            displayName: job.displayName,
            jobType: job.jobType,
            cronExpression: cron,
            timeZoneId: updated.timeZoneId,
            data: job.data,
            metadata: job.metadata,
          });
        }
        refresh(env);
        const words = describeCron(cron, 'en');
        return paused
          ? `Job ${jobLabel(job)} on ${env.label} stays paused. resume_job will now restore "${cron}"${words ? ` (${words})` : ''}.`
          : `Job ${jobLabel(job)} on ${env.label} now runs "${cron}"${words ? ` (${words})` : ''} in ${updated.timeZoneId}.`;
      },
    }),
    writeTool({
      name: 'create_job',
      description: `Create a recurring job. The user confirms first and sees every value. At most ${MAX_CONFIRM_ITEMS} data and ${MAX_CONFIRM_ITEMS} metadata items, each value at most ${MAX_SHOWN_CHARS} characters. The API does not return the new id; find it with list_jobs and a filter.`,
      properties: {
        name: { type: 'string', description: 'Display name.' },
        jobType: { type: 'string', description: 'What the server runs, see get_catalog "types".' },
        cron: cronProperty,
        timeZone: {
          ...timeZoneProperty,
          description: `${timeZoneProperty.description} Default UTC.`,
        },
        data: {
          type: 'array',
          description: 'Job parameters.',
          maxItems: MAX_CONFIRM_ITEMS,
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              value: { type: 'string' },
              method: { type: 'string', enum: ['get', 'post'], description: 'Default post.' },
            },
            required: ['name', 'value'],
            additionalProperties: false,
          },
        },
        metadata: {
          type: 'array',
          description: 'Metadata, see get_catalog "metadata" for documented keys.',
          maxItems: MAX_CONFIRM_ITEMS,
          items: {
            type: 'object',
            properties: { name: { type: 'string' }, value: { type: 'string' } },
            required: ['name', 'value'],
            additionalProperties: false,
          },
        },
      },
      required: ['name', 'jobType', 'cron'],
      parse: (args): CreateJobPayload => ({
        displayName: shown(requiredString(args, 'name'), 'name'),
        jobType: shown(requiredString(args, 'jobType'), 'jobType'),
        cronExpression: parseCronArg(args),
        timeZoneId: shown(optionalString(args, 'timeZone'), 'timeZone') ?? 'UTC',
        data: parseDataItems(args.data),
        metadata: parseMetadataItems(args.metadata),
      }),
      summary: async (env, payload) =>
        renderSummary(
          t('agent.confirm.create'),
          [
            envField(env),
            [t('agent.confirm.field.name'), show(payload.displayName)],
            [t('agent.confirm.field.type'), show(payload.jobType)],
            [t('agent.confirm.field.schedule'), show(payload.cronExpression)],
            [t('agent.confirm.field.timeZone'), show(payload.timeZoneId)],
            [
              t('agent.confirm.field.data'),
              (payload.data ?? []).map(
                (d) => `${show(d.name)} = ${show(d.value)} (${d.jobDataType})`,
              ),
            ],
            [
              t('agent.confirm.field.metadata'),
              (payload.metadata ?? []).map((m) => `${show(m.name)} = ${show(m.value)}`),
            ],
          ],
          t('agent.confirm.none'),
        ),
      run: async (env, payload) => {
        await api.createJob(env.target, payload);
        refresh(env);
        return `Created job "${payload.displayName}" on ${env.label}.`;
      },
    }),
    writeTool({
      name: 'delete_job',
      description:
        'Delete a job permanently. Prefer pause_job when the job may be needed again. The user confirms first.',
      properties: { jobId: jobIdProperty },
      required: ['jobId'],
      parse: parseJob,
      summary: async (env, { jobId }) => {
        const job = await lookupJob(env, jobId);
        return renderSummary(
          t('agent.confirm.delete'),
          [
            envField(env),
            jobField(jobId, job),
            [t('agent.confirm.field.type'), job ? show(job.jobType) : unknown()],
            [t('agent.confirm.field.schedule'), job ? show(job.cronExpression) : unknown()],
          ],
          t('agent.confirm.none'),
        );
      },
      run: async (env, { jobId }) => {
        const job = await api.getJob(env.target, jobId);
        await api.deleteJob(env.target, job.jobId);
        refresh(env);
        return `Deleted job ${jobLabel(job)} on ${env.label}.`;
      },
    }),
  ];
}
