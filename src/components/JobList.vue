<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useApi } from '@/composables/useApi';
import { usePlugins } from '@/composables/usePlugins';
import { useJobEditor } from '@/composables/useJobEditor';
import { describeCron } from '@/lib/cron';
import { shortTimeZone } from '@/lib/timezones';
import { formatDateTime, parseApiDate, relativeTime } from '@/lib/format';
import ConfirmDialog from '@/components/ConfirmDialog.vue';
import type { RecurringJob } from '@/types';

const { t, locale } = useI18n();
const {
  jobs,
  loading,
  fetchJobs,
  triggerJob,
  deleteJob,
  isJobPaused,
  getOriginalCron,
  pauseJob,
  unpauseJob,
} = useApi();
const { activeEnv } = usePlugins();
const { openEditor } = useJobEditor();

const search = ref('');
const triggeredId = ref<number | null>(null);
const expandedJson = ref(new Set<number>());
const openMenuId = ref<number | null>(null);
const pending = ref<{ action: 'trigger' | 'delete'; job: RecurringJob } | null>(null);

const isProduction = computed(() => activeEnv.value?.production ?? false);

const filteredJobs = computed(() => {
  const query = search.value.trim().toLowerCase();
  if (!query) return jobs.value;
  return jobs.value.filter((job) =>
    [job.displayName, job.jobType, String(job.jobId)].some((v) => v.toLowerCase().includes(query)),
  );
});

function nextRun(job: RecurringJob) {
  if (isJobPaused(job)) return null;
  const date = parseApiDate(job.nextExecution);
  return date
    ? { text: formatDateTime(date, locale.value), relative: relativeTime(date, locale.value) }
    : null;
}

function toggleJson(jobId: number) {
  if (expandedJson.value.has(jobId)) expandedJson.value.delete(jobId);
  else expandedJson.value.add(jobId);
}

function closeMenu() {
  openMenuId.value = null;
}

async function runTrigger(job: RecurringJob) {
  triggeredId.value = job.jobId;
  await triggerJob(job.jobId);
  setTimeout(() => {
    triggeredId.value = null;
  }, 1500);
}

function requestTrigger(job: RecurringJob) {
  closeMenu();
  if (isProduction.value) pending.value = { action: 'trigger', job };
  else runTrigger(job);
}

function requestDelete(job: RecurringJob) {
  closeMenu();
  pending.value = { action: 'delete', job };
}

async function confirmPending() {
  const current = pending.value;
  pending.value = null;
  if (!current) return;
  if (current.action === 'trigger') await runTrigger(current.job);
  else await deleteJob(current.job.jobId);
}

function unpause(job: RecurringJob) {
  if (getOriginalCron(job)) unpauseJob(job);
  else openEditor(job);
}

onMounted(() => document.addEventListener('click', closeMenu));
onUnmounted(() => document.removeEventListener('click', closeMenu));
</script>

<template>
  <div>
    <div class="mb-4 flex items-center justify-between gap-4">
      <h2 class="text-base font-medium text-gray-700 dark:text-gray-300">
        {{ t('jobs.title') }}
        <span v-if="jobs.length" class="text-sm text-gray-400">({{ jobs.length }})</span>
      </h2>
      <div class="flex items-center gap-2">
        <input
          v-model="search"
          type="search"
          :placeholder="t('jobs.search')"
          class="input-sm w-64"
        />
        <button :disabled="loading" class="btn" @click="fetchJobs()">
          <svg
            class="h-3.5 w-3.5"
            :class="{ 'animate-spin': loading }"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            stroke-width="2"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
            />
          </svg>
          {{ loading ? t('common.loading') : t('common.refresh') }}
        </button>
        <button class="btn-primary" @click="openEditor(null)">+ {{ t('jobs.new') }}</button>
      </div>
    </div>

    <div v-if="loading && jobs.length === 0" class="py-12 text-center text-gray-400">
      {{ t('common.loading') }}
    </div>
    <div v-else-if="filteredJobs.length === 0" class="py-12 text-center text-gray-400">
      {{ t('jobs.empty') }}
    </div>

    <table v-else class="w-full text-sm">
      <thead>
        <tr
          class="border-b border-gray-200 text-left text-gray-500 dark:border-gray-700 dark:text-gray-400"
        >
          <th class="pr-3 pb-2 pl-2 font-medium">{{ t('job.name') }}</th>
          <th class="pr-3 pb-2 font-medium">{{ t('job.type') }}</th>
          <th class="pr-3 pb-2 font-medium">{{ t('job.cron') }}</th>
          <th class="pr-3 pb-2 font-medium">{{ t('job.timeZone') }}</th>
          <th class="pr-3 pb-2 font-medium">{{ t('jobs.nextExecution') }}</th>
          <th class="pr-2 pb-2" />
        </tr>
      </thead>
      <tbody>
        <template v-for="job in filteredJobs" :key="job.jobId">
          <tr
            class="cursor-pointer border-b border-gray-100 transition-colors dark:border-gray-800"
            :class="
              isJobPaused(job)
                ? 'bg-yellow-50/50 dark:bg-yellow-900/20'
                : 'hover:bg-gray-50 dark:hover:bg-gray-800'
            "
            @click="openEditor(job)"
          >
            <td class="py-2.5 pr-3 pl-2 font-medium text-gray-800 dark:text-gray-200">
              <div>{{ job.displayName }}</div>
              <span
                v-if="isJobPaused(job)"
                class="mt-0.5 inline-block rounded bg-yellow-200 px-1.5 py-0.5 text-[10px] font-semibold text-yellow-800 uppercase dark:bg-yellow-800 dark:text-yellow-200"
                >{{ t('jobs.paused') }}</span
              >
            </td>
            <td
              class="max-w-xs truncate py-2.5 pr-3 text-gray-600 dark:text-gray-400"
              :title="job.jobType"
            >
              <code class="code inline-block max-w-full truncate align-middle">{{
                job.jobType
              }}</code>
            </td>
            <td
              class="py-2.5 pr-3 whitespace-nowrap text-gray-600 dark:text-gray-400"
              :title="describeCron(job.cronExpression, locale) ?? job.cronExpression"
            >
              <code class="code">{{ job.cronExpression }}</code>
            </td>
            <td
              class="py-2.5 pr-3 whitespace-nowrap text-gray-600 dark:text-gray-400"
              :title="job.timeZoneId"
            >
              {{ shortTimeZone(job.timeZoneId) }}
            </td>
            <td
              class="py-2.5 pr-3 whitespace-nowrap text-gray-600 dark:text-gray-400"
              :title="job.nextExecution"
            >
              <template v-if="nextRun(job)">
                <div>{{ nextRun(job)?.text }}</div>
                <div class="text-xs text-gray-400">{{ nextRun(job)?.relative }}</div>
              </template>
              <template v-else>-</template>
            </td>
            <td class="py-2.5 pr-2 text-right whitespace-nowrap">
              <div class="flex items-center justify-end gap-0.5">
                <button
                  class="rounded p-1.5 transition-colors"
                  :class="
                    triggeredId === job.jobId
                      ? 'bg-green-50 text-green-600 dark:bg-green-900/20 dark:text-green-400'
                      : 'text-orange-500 hover:bg-orange-50 dark:text-orange-400 dark:hover:bg-orange-900/20'
                  "
                  :disabled="triggeredId === job.jobId"
                  :title="triggeredId === job.jobId ? t('jobs.triggered') : t('jobs.trigger')"
                  @click.stop="requestTrigger(job)"
                >
                  <svg
                    v-if="triggeredId === job.jobId"
                    class="h-5 w-5 animate-spin"
                    fill="none"
                    viewBox="0 0 24 24"
                  >
                    <circle
                      class="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      stroke-width="3"
                    />
                    <path
                      class="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
                    />
                  </svg>
                  <svg
                    v-else
                    class="h-5 w-5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    stroke-width="2"
                  >
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z"
                    />
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                    />
                  </svg>
                </button>
                <button
                  v-if="isJobPaused(job)"
                  class="rounded p-1.5 text-green-600 transition-colors hover:bg-green-50 dark:text-green-400 dark:hover:bg-green-900/20"
                  :title="getOriginalCron(job) ? t('jobs.resume') : t('jobs.resumeManual')"
                  @click.stop="unpause(job)"
                >
                  <svg
                    class="h-5 w-5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    stroke-width="2"
                  >
                    <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                </button>
                <button
                  v-else
                  class="rounded p-1.5 text-yellow-500 transition-colors hover:bg-yellow-50 dark:text-yellow-400 dark:hover:bg-yellow-900/20"
                  :title="t('jobs.pause')"
                  @click.stop="pauseJob(job)"
                >
                  <svg
                    class="h-5 w-5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    stroke-width="2"
                  >
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      d="M10 9v6m4-6v6m7-3a9 9 0 11-18 0 9 9 0 0118 0z"
                    />
                  </svg>
                </button>
                <div class="relative inline-block">
                  <button
                    class="rounded p-1.5 text-gray-400 transition-colors hover:bg-gray-100 dark:text-gray-500 dark:hover:bg-gray-700"
                    :title="t('jobs.more')"
                    @click.stop="openMenuId = openMenuId === job.jobId ? null : job.jobId"
                  >
                    <svg class="h-5 w-5" fill="currentColor" viewBox="0 0 20 20">
                      <circle cx="10" cy="4" r="1.5" />
                      <circle cx="10" cy="10" r="1.5" />
                      <circle cx="10" cy="16" r="1.5" />
                    </svg>
                  </button>
                  <div
                    v-if="openMenuId === job.jobId"
                    class="absolute top-full right-0 z-10 mt-1 w-40 rounded-lg border border-gray-200 bg-white py-1 text-left shadow-lg dark:border-gray-600 dark:bg-gray-700"
                  >
                    <button
                      class="w-full px-3 py-1.5 text-left text-xs text-blue-600 hover:bg-gray-50 dark:text-blue-400 dark:hover:bg-gray-600"
                      @click.stop="(closeMenu(), openEditor(job))"
                    >
                      {{ t('common.edit') }}
                    </button>
                    <button
                      class="w-full px-3 py-1.5 text-left text-xs text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-600"
                      @click.stop="(closeMenu(), toggleJson(job.jobId))"
                    >
                      {{ expandedJson.has(job.jobId) ? t('jobs.hideJson') : t('jobs.showJson') }}
                    </button>
                    <hr class="my-1 border-gray-200 dark:border-gray-600" />
                    <button
                      class="w-full px-3 py-1.5 text-left text-xs text-red-500 hover:bg-gray-50 dark:text-red-400 dark:hover:bg-gray-600"
                      @click.stop="requestDelete(job)"
                    >
                      {{ t('common.delete') }}
                    </button>
                  </div>
                </div>
              </div>
            </td>
          </tr>
          <tr v-if="expandedJson.has(job.jobId)">
            <td colspan="6" class="bg-gray-50 px-4 py-2 dark:bg-gray-800">
              <pre
                class="max-h-64 overflow-auto font-mono text-xs whitespace-pre-wrap text-gray-600 dark:text-gray-300"
                >{{ JSON.stringify(job, null, 2) }}</pre
              >
            </td>
          </tr>
        </template>
      </tbody>
    </table>

    <ConfirmDialog
      :visible="pending !== null"
      :danger="pending?.action === 'delete' || isProduction"
      :message="
        pending?.action === 'delete'
          ? t('jobs.confirmDelete', { name: pending.job.displayName })
          : t('jobs.confirmTriggerProd', { name: pending?.job.displayName ?? '' })
      "
      :confirm-label="pending?.action === 'delete' ? t('common.delete') : t('jobs.trigger')"
      :require-text="pending?.action === 'delete' && isProduction ? pending.job.displayName : null"
      @confirm="confirmPending"
      @cancel="pending = null"
    />
  </div>
</template>
