import { ref, watch } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import { i18n } from '@/i18n';
import { PAUSED_CRON } from '@/lib/cron';
import { usePlugins } from '@/composables/usePlugins';
import type {
  ApiReply,
  ApiTarget,
  ApiResponse,
  CreateJobPayload,
  MetadataItem,
  MetadataOption,
  RecurringJob,
  UpdateJobDataPayload,
  ValidationMessage,
} from '@/types';

const { plugins, activePlugin, activeEnv, connectionKey } = usePlugins();
const t = i18n.global.t;

const jobs = ref<RecurringJob[]>([]);
const metadataOptions = ref<MetadataOption[]>([]);
const loading = ref(false);
const error = ref<string | null>(null);
const validationMessages = ref<ValidationMessage[] | null>(null);

export class ApiError extends Error {
  constructor(
    message: string,
    public validationMessages: ValidationMessage[] | null = null,
  ) {
    super(message);
  }
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** Same format as `connectionKey`: "plugin/env". */
export function targetKey(target: ApiTarget): string {
  return `${target.pluginId}/${target.envId}`;
}

function activeTarget(): ApiTarget {
  if (!activePlugin.value || !activeEnv.value) throw new ApiError(t('errors.noConnection'));
  return { pluginId: activePlugin.value.id, envId: activeEnv.value.id };
}

async function request<T>(
  target: ApiTarget,
  path: string,
  method = 'GET',
  payload?: unknown,
): Promise<T> {
  const reply = await invoke<ApiReply>('api_request', {
    request: {
      pluginId: target.pluginId,
      envId: target.envId,
      method,
      path,
      body: payload === undefined ? null : JSON.stringify(payload),
    },
  });
  if (!reply.contentType.includes('json')) {
    throw new ApiError(t('errors.nonJson', { status: reply.status }));
  }
  const body: ApiResponse<T> = JSON.parse(reply.body);
  if (!body.isSuccess) {
    throw new ApiError(
      body.message || t('errors.api', { status: reply.status }),
      body.validationMessages,
    );
  }
  return body.data;
}

// Pausing stores the original cron in job metadata. localStorage is a per-machine fallback.
const ORIGINAL_CRON_KEY = '_originalCron';
const STORAGE_KEY = 'hangremote.pausedCrons';

function getSavedCrons(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

function setSavedCron(key: string, jobId: number, cron: string | null) {
  const saved = getSavedCrons();
  if (cron) saved[`${key}/${jobId}`] = cron;
  else delete saved[`${key}/${jobId}`];
  localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
}

function isJobPaused(job: RecurringJob): boolean {
  return job.cronExpression === PAUSED_CRON;
}

/** `key` is the "plugin/env" connection the job belongs to, the active one by default. */
function getOriginalCron(job: RecurringJob, key = connectionKey.value): string | null {
  return (
    job.metadata?.find((m) => m.name === ORIGINAL_CRON_KEY)?.value ||
    getSavedCrons()[`${key}/${job.jobId}`] ||
    null
  );
}

function jobPayload(job: RecurringJob, cronExpression: string, metadata: MetadataItem[]) {
  return {
    displayName: job.displayName,
    jobType: job.jobType,
    cronExpression,
    timeZoneId: job.timeZoneId,
    data: job.data,
    metadata,
  };
}

/**
 * Calls against an explicit environment. They throw `ApiError` on failure and leave the UI state
 * alone; the UI actions below wrap them, and the agent tools call them directly.
 */
const remote = {
  async listJobs(target: ApiTarget): Promise<RecurringJob[]> {
    const list = await request<RecurringJob[]>(target, '/recurringJob');
    // The list returns minimal data; details carry cron, time zone, data and metadata.
    return Promise.all(
      list.map(async (job) => {
        try {
          return { ...job, ...(await request<RecurringJob>(target, `/recurringJob/${job.jobId}`)) };
        } catch {
          return job;
        }
      }),
    );
  },

  getJob(target: ApiTarget, jobId: number): Promise<RecurringJob> {
    return request<RecurringJob>(target, `/recurringJob/${jobId}`);
  },

  /** Empty when the plugin has no metadata options endpoint. */
  async metadataOptions(target: ApiTarget): Promise<MetadataOption[]> {
    const path = plugins.value.find((p) => p.id === target.pluginId)?.metadataOptionsPath;
    return path ? request<MetadataOption[]>(target, path) : [];
  },

  createJob(target: ApiTarget, payload: CreateJobPayload) {
    return request(target, '/recurringJob', 'POST', payload);
  },

  updateJob(target: ApiTarget, jobId: number, payload: CreateJobPayload) {
    return request(target, `/recurringJob/${jobId}`, 'PUT', payload);
  },

  deleteJob(target: ApiTarget, jobId: number) {
    return request(target, `/recurringJob/${jobId}`, 'DELETE');
  },

  triggerJob(target: ApiTarget, jobId: number) {
    return request(target, `/recurringJob/${jobId}/trigger`);
  },

  updateJobData(target: ApiTarget, payload: UpdateJobDataPayload) {
    return request(target, '/jobData', 'PUT', {
      jobId: payload.jobId,
      data: payload.data,
      metadata: payload.metadata || [],
    });
  },

  pauseJob(target: ApiTarget, job: RecurringJob) {
    setSavedCron(targetKey(target), job.jobId, job.cronExpression);
    const metadata = (job.metadata || []).filter((m) => m.name !== ORIGINAL_CRON_KEY);
    metadata.push({ name: ORIGINAL_CRON_KEY, value: job.cronExpression });
    return request(
      target,
      `/recurringJob/${job.jobId}`,
      'PUT',
      jobPayload(job, PAUSED_CRON, metadata),
    );
  },

  async resumeJob(target: ApiTarget, job: RecurringJob) {
    const key = targetKey(target);
    const originalCron = getOriginalCron(job, key);
    if (!originalCron) throw new ApiError(t('errors.noOriginalCron'));
    const metadata = (job.metadata || []).filter((m) => m.name !== ORIGINAL_CRON_KEY);
    await request(
      target,
      `/recurringJob/${job.jobId}`,
      'PUT',
      jobPayload(job, originalCron, metadata),
    );
    setSavedCron(key, job.jobId, null);
  },
};

/** Runs a mutating call with shared loading/error handling and refreshes the list on success. */
async function mutate(action: () => Promise<unknown>): Promise<boolean> {
  loading.value = true;
  error.value = null;
  validationMessages.value = null;
  try {
    await action();
    await fetchJobs();
    return true;
  } catch (e) {
    error.value = errorMessage(e);
    validationMessages.value = e instanceof ApiError ? e.validationMessages : null;
    return false;
  } finally {
    loading.value = false;
  }
}

async function fetchJobs() {
  const key = connectionKey.value;
  loading.value = true;
  error.value = null;
  try {
    const detailed = await remote.listJobs(activeTarget());
    if (key === connectionKey.value) jobs.value = detailed;
  } catch (e) {
    if (key === connectionKey.value) error.value = errorMessage(e);
  } finally {
    loading.value = false;
  }
}

/** Reloads the job list when `target` is the environment shown in the UI. */
async function refreshIfActive(target: ApiTarget) {
  if (targetKey(target) === connectionKey.value) await fetchJobs();
}

async function fetchMetadataOptions() {
  metadataOptions.value = [];
  if (!activePlugin.value?.metadataOptionsPath) return;
  try {
    metadataOptions.value = await remote.metadataOptions(activeTarget());
  } catch {
    // Optional endpoint: the catalog still works from the keys jobs already use.
  }
}

function createJob(payload: CreateJobPayload) {
  return mutate(() => remote.createJob(activeTarget(), payload));
}

function updateJob(jobId: number, payload: CreateJobPayload) {
  return mutate(() => remote.updateJob(activeTarget(), jobId, payload));
}

function deleteJob(jobId: number) {
  return mutate(() => remote.deleteJob(activeTarget(), jobId));
}

function updateJobData(payload: UpdateJobDataPayload) {
  return mutate(() => remote.updateJobData(activeTarget(), payload));
}

async function triggerJob(jobId: number): Promise<boolean> {
  error.value = null;
  try {
    await remote.triggerJob(activeTarget(), jobId);
    return true;
  } catch (e) {
    error.value = errorMessage(e);
    return false;
  }
}

function pauseJob(job: RecurringJob) {
  return mutate(() => remote.pauseJob(activeTarget(), job));
}

async function unpauseJob(job: RecurringJob): Promise<boolean> {
  if (!getOriginalCron(job)) {
    error.value = t('errors.noOriginalCron');
    return false;
  }
  return mutate(() => remote.resumeJob(activeTarget(), job));
}

watch(connectionKey, (key) => {
  jobs.value = [];
  metadataOptions.value = [];
  error.value = null;
  if (key) {
    fetchJobs();
    fetchMetadataOptions();
  }
});

export function useApi() {
  return {
    jobs,
    metadataOptions,
    loading,
    error,
    validationMessages,
    remote,
    refreshIfActive,
    fetchJobs,
    fetchMetadataOptions,
    createJob,
    updateJob,
    deleteJob,
    triggerJob,
    isJobPaused,
    getOriginalCron,
    pauseJob,
    unpauseJob,
    updateJobData,
    ORIGINAL_CRON_KEY,
  };
}
