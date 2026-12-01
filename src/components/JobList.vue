<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useApi } from '@/composables/useApi';
import { usePlugins } from '@/composables/usePlugins';
import { useJobEditor } from '@/composables/useJobEditor';
import { describeCron } from '@/lib/cron';
import { shortTimeZone } from '@/lib/timezones';
import { formatShortDateTime, parseApiDate, relativeTime } from '@/lib/format';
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
    ? { text: formatShortDateTime(date, locale.value), relative: relativeTime(date, locale.value) }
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
    <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-lg font-semibold text-gray-900 dark:text-gray-50">
        {{ t('jobs.title') }}
        <span v-if="jobs.length" class="ml-1 text-sm font-normal text-gray-400">{{
          jobs.length
        }}</span>
      </h1>
      <div class="flex items-center gap-2">
        <input
          v-model="search"
          type="search"
          :placeholder="t('jobs.search')"
          class="input-sm w-56"
        />
        <button
          :disabled="loading"
          class="btn"
          :title="t('common.refresh')"
          :aria-label="t('common.refresh')"
          @click="fetchJobs()"
        >
          <svg
            class="h-4 w-4"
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

    <div v-else class="card">
      <table class="w-full table-fixed text-sm">
        <colgroup>
          <col />
          <col class="w-[34%]" />
          <col class="w-[18%]" />
          <col class="w-28" />
        </colgroup>
        <thead>
          <tr
            class="border-b border-gray-200 text-left text-xs font-medium tracking-wide text-gray-500 uppercase dark:border-gray-700 dark:text-gray-400 [&>th]:bg-gray-50 dark:[&>th]:bg-gray-800/60 [&>th:first-child]:rounded-tl-lg [&>th:last-child]:rounded-tr-lg"
          >
            <th class="px-4 py-2.5 font-medium">{{ t('jobs.job') }}</th>
            <th class="px-3 py-2.5 font-medium">{{ t('job.schedule') }}</th>
            <th class="px-3 py-2.5 font-medium">{{ t('jobs.nextExecution') }}</th>
            <th class="px-3 py-2.5" />
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100 dark:divide-gray-700/60">
          <template v-for="job in filteredJobs" :key="job.jobId">
            <tr
              class="cursor-pointer transition-colors"
              :class="
                isJobPaused(job)
                  ? 'bg-yellow-50/60 hover:bg-yellow-50 dark:bg-yellow-500/5 dark:hover:bg-yellow-500/10'
                  : 'hover:bg-gray-50 dark:hover:bg-gray-700/40'
              "
              @click="openEditor(job)"
            >
              <td class="px-4 py-3">
                <div class="flex items-center gap-2">
                  <span class="truncate font-medium text-gray-900 dark:text-gray-100">{{
                    job.displayName
                  }}</span>
                  <span
                    v-if="isJobPaused(job)"
                    class="shrink-0 rounded bg-yellow-100 px-1.5 py-0.5 text-[10px] font-semibold text-yellow-700 uppercase dark:bg-yellow-500/15 dark:text-yellow-400"
                    >{{ t('jobs.paused') }}</span
                  >
                </div>
                <div class="truncate font-mono text-xs text-gray-500" :title="job.jobType">
                  {{ job.jobType }}
                </div>
              </td>
              <td class="px-3 py-3" :title="job.cronExpression">
                <code class="font-mono text-xs text-gray-700 dark:text-gray-300">{{
                  job.cronExpression
                }}</code>
                <div class="truncate text-xs text-gray-500" :title="job.timeZoneId">
                  <template v-if="isJobPaused(job)">{{ t('jobs.paused') }}</template>
                  <template v-else>
                    {{ describeCron(job.cronExpression, locale) }}
                    <span class="text-gray-400">({{ shortTimeZone(job.timeZoneId) }})</span>
                  </template>
                </div>
              </td>
              <td class="px-3 py-3 text-gray-700 dark:text-gray-300" :title="job.nextExecution">
                <template v-if="nextRun(job)">
                  <div class="truncate">{{ nextRun(job)?.text }}</div>
                  <div class="text-xs text-gray-500">{{ nextRun(job)?.relative }}</div>
                </template>
                <span v-else class="text-gray-400">-</span>
              </td>
              <td class="px-3 py-3 text-right whitespace-nowrap">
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
              <td colspan="4" class="bg-gray-50 px-4 py-2 dark:bg-gray-900/60">
                <pre
                  class="max-h-64 overflow-auto font-mono text-xs whitespace-pre-wrap text-gray-600 dark:text-gray-300"
                  >{{ JSON.stringify(job, null, 2) }}</pre
                >
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>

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
