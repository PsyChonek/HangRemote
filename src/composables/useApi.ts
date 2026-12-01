import { ref, watch } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import { i18n } from '@/i18n';
import { PAUSED_CRON } from '@/lib/cron';
import { usePlugins } from '@/composables/usePlugins';
import type {
  ApiReply,
  ApiResponse,
  CreateJobPayload,
  MetadataItem,
  MetadataOption,
  RecurringJob,
  UpdateJobDataPayload,
  ValidationMessage,
} from '@/types';

const { activePlugin, activeEnv, connectionKey } = usePlugins();
const t = i18n.global.t;

const jobs = ref<RecurringJob[]>([]);
const metadataOptions = ref<MetadataOption[]>([]);
const loading = ref(false);
const error = ref<string | null>(null);
const validationMessages = ref<ValidationMessage[] | null>(null);

class ApiError extends Error {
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

async function request<T>(path: string, method = 'GET', payload?: unknown): Promise<T> {
  if (!activePlugin.value || !activeEnv.value) throw new ApiError(t('errors.noConnection'));
  const reply = await invoke<ApiReply>('api_request', {
    request: {
      pluginId: activePlugin.value.id,
      envId: activeEnv.value.id,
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
    const list = await request<RecurringJob[]>('/recurringJob');
    // The list returns minimal data; details carry cron, time zone, data and metadata.
    const detailed = await Promise.all(
      list.map(async (job) => {
        try {
          return { ...job, ...(await request<RecurringJob>(`/recurringJob/${job.jobId}`)) };
        } catch {
          return job;
        }
      }),
    );
    if (key === connectionKey.value) jobs.value = detailed;
  } catch (e) {
    if (key === connectionKey.value) error.value = errorMessage(e);
  } finally {
    loading.value = false;
  }
}

async function fetchMetadataOptions() {
  const path = activePlugin.value?.metadataOptionsPath;
  metadataOptions.value = [];
  if (!path) return;
  try {
    metadataOptions.value = await request<MetadataOption[]>(path);
  } catch {
    // Optional endpoint: the catalog still works from the keys jobs already use.
  }
}

function createJob(payload: CreateJobPayload) {
  return mutate(() => request('/recurringJob', 'POST', payload));
}

function updateJob(jobId: number, payload: CreateJobPayload) {
  return mutate(() => request(`/recurringJob/${jobId}`, 'PUT', payload));
}

function deleteJob(jobId: number) {
  return mutate(() => request(`/recurringJob/${jobId}`, 'DELETE'));
}

function updateJobData(payload: UpdateJobDataPayload) {
  return mutate(() =>
    request('/jobData', 'PUT', {
      jobId: payload.jobId,
      data: payload.data,
      metadata: payload.metadata || [],
    }),
  );
}

async function triggerJob(jobId: number): Promise<boolean> {
  error.value = null;
  try {
    await request(`/recurringJob/${jobId}/trigger`);
    return true;
  } catch (e) {
    error.value = errorMessage(e);
    return false;
  }
}

// Pausing stores the original cron in job metadata. localStorage is a per-machine fallback.
const ORIGINAL_CRON_KEY = '_originalCron';
const STORAGE_KEY = 'hangremote.pausedCrons';

function storageKey(jobId: number) {
  return `${connectionKey.value}/${jobId}`;
}

function getSavedCrons(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

function setSavedCron(jobId: number, cron: string | null) {
  const saved = getSavedCrons();
  if (cron) saved[storageKey(jobId)] = cron;
  else delete saved[storageKey(jobId)];
  localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
}

function isJobPaused(job: RecurringJob): boolean {
  return job.cronExpression === PAUSED_CRON;
}

function getOriginalCron(job: RecurringJob): string | null {
  return (
    job.metadata?.find((m) => m.name === ORIGINAL_CRON_KEY)?.value ||
    getSavedCrons()[storageKey(job.jobId)] ||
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

function pauseJob(job: RecurringJob) {
  setSavedCron(job.jobId, job.cronExpression);
  const metadata = (job.metadata || []).filter((m) => m.name !== ORIGINAL_CRON_KEY);
  metadata.push({ name: ORIGINAL_CRON_KEY, value: job.cronExpression });
  return mutate(() =>
    request(`/recurringJob/${job.jobId}`, 'PUT', jobPayload(job, PAUSED_CRON, metadata)),
  );
}

async function unpauseJob(job: RecurringJob): Promise<boolean> {
  const originalCron = getOriginalCron(job);
  if (!originalCron) {
    error.value = t('errors.noOriginalCron');
    return false;
  }
  const metadata = (job.metadata || []).filter((m) => m.name !== ORIGINAL_CRON_KEY);
  const ok = await mutate(() =>
    request(`/recurringJob/${job.jobId}`, 'PUT', jobPayload(job, originalCron, metadata)),
  );
  if (ok) setSavedCron(job.jobId, null);
  return ok;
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
