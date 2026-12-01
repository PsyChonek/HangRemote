<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useApi } from '@/composables/useApi';
import { usePlugins } from '@/composables/usePlugins';
import { useJobEditor } from '@/composables/useJobEditor';
import { dataCatalog, jobTypeCatalog, metadataCatalog } from '@/lib/catalog';

type Tab = 'metadata' | 'data' | 'types';

const { t } = useI18n();
const { jobs, metadataOptions, loading } = useApi();
const { activePlugin, activeEnv } = usePlugins();
const { openEditor } = useJobEditor();

const tab = ref<Tab>('metadata');
const search = ref('');
const showInternal = ref(false);

function matches(...values: (string | null | undefined)[]) {
  const query = search.value.trim().toLowerCase();
  return !query || values.some((v) => v?.toLowerCase().includes(query));
}

const metadataRows = computed(() =>
  metadataCatalog(jobs.value, metadataOptions.value).filter(
    (r) =>
      (showInternal.value || !r.internal) &&
      matches(r.name, r.option?.description, ...r.usages.map((u) => u.job.displayName)),
  ),
);

const dataRows = computed(() =>
  dataCatalog(jobs.value).filter((r) => matches(r.name, ...r.usages.map((u) => u.job.displayName))),
);

const typeRows = computed(() =>
  jobTypeCatalog(jobs.value).filter((r) =>
    matches(r.jobType, ...r.dataKeys, ...r.metadataKeys, ...r.jobs.map((j) => j.displayName)),
  ),
);

const TABS: Tab[] = ['metadata', 'data', 'types'];
</script>

<template>
  <div v-if="!activeEnv" class="py-12 text-center text-gray-400">{{ t('onboarding.title') }}</div>
  <div v-else>
    <div class="mb-4 flex items-center justify-between gap-4">
      <div class="flex gap-1 rounded-lg bg-gray-100 p-1 dark:bg-gray-700">
        <button
          v-for="name in TABS"
          :key="name"
          class="rounded-md px-3 py-1.5 text-sm font-medium transition-colors"
          :class="
            tab === name
              ? 'bg-white text-blue-600 shadow-sm dark:bg-gray-800 dark:text-blue-400'
              : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'
          "
          @click="tab = name"
        >
          {{ t(`catalog.tabs.${name}`) }}
        </button>
      </div>
      <div class="flex items-center gap-3">
        <label v-if="tab === 'metadata'" class="flex items-center gap-1.5 text-xs text-gray-500">
          <input v-model="showInternal" type="checkbox" />
          {{ t('catalog.showInternal') }}
        </label>
        <input
          v-model="search"
          type="search"
          :placeholder="t('catalog.search')"
          class="input-sm w-64"
        />
      </div>
    </div>

    <p v-if="loading && !jobs.length" class="py-12 text-center text-gray-400">
      {{ t('common.loading') }}
    </p>

    <template v-else-if="tab === 'metadata'">
      <p v-if="!activePlugin?.metadataOptionsPath" class="mb-3 text-xs text-gray-400">
        {{ t('catalog.noOptionsEndpoint') }}
      </p>
      <div class="card divide-y divide-gray-100 dark:divide-gray-700">
        <div v-for="row in metadataRows" :key="row.name" class="p-4">
          <div class="flex flex-wrap items-baseline gap-2">
            <code class="code font-semibold text-gray-800 dark:text-gray-100">{{ row.name }}</code>
            <span v-if="row.option?.valueType" class="chip font-mono">{{
              row.option.valueType
            }}</span>
            <span v-if="row.option?.defaultValue" class="text-xs text-gray-500">
              {{ t('catalog.default') }} <code>{{ row.option.defaultValue }}</code>
            </span>
            <span v-if="row.option?.example" class="text-xs text-gray-500">
              {{ t('catalog.example') }} <code>{{ row.option.example }}</code>
            </span>
            <span
              v-if="!row.option && !row.internal"
              class="chip bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"
            >
              {{ t('catalog.undocumented') }}
            </span>
          </div>
          <p v-if="row.option?.description" class="mt-1 text-sm text-gray-600 dark:text-gray-400">
            {{ row.option.description }}
          </p>
          <div class="mt-2 flex flex-wrap gap-1.5">
            <span v-if="!row.usages.length" class="text-xs text-gray-400">{{
              t('catalog.unused')
            }}</span>
            <button
              v-for="usage in row.usages"
              :key="usage.job.jobId"
              class="chip hover:bg-blue-100 dark:hover:bg-blue-900/30"
              @click="openEditor(usage.job)"
            >
              {{ usage.job.displayName }} = <code class="font-semibold">{{ usage.value }}</code>
            </button>
          </div>
        </div>
        <p v-if="!metadataRows.length" class="p-6 text-center text-sm text-gray-400">
          {{ t('catalog.empty') }}
        </p>
      </div>
    </template>

    <div v-else-if="tab === 'data'" class="card divide-y divide-gray-100 dark:divide-gray-700">
      <div v-for="row in dataRows" :key="row.name" class="p-4">
        <code class="code font-semibold text-gray-800 dark:text-gray-100">{{ row.name }}</code>
        <span class="ml-2 text-xs text-gray-400">{{ t('catalog.usedBy', row.usages.length) }}</span>
        <div class="mt-2 flex flex-wrap gap-1.5">
          <button
            v-for="(usage, i) in row.usages"
            :key="i"
            class="chip max-w-full hover:bg-blue-100 dark:hover:bg-blue-900/30"
            :title="usage.value"
            @click="openEditor(usage.job)"
          >
            <span class="font-mono text-[10px] text-gray-400 uppercase">{{ usage.method }}</span>
            {{ usage.job.displayName }} =
            <code class="truncate font-semibold">{{ usage.value }}</code>
          </button>
        </div>
      </div>
      <p v-if="!dataRows.length" class="p-6 text-center text-sm text-gray-400">
        {{ t('catalog.empty') }}
      </p>
    </div>

    <div v-else class="card overflow-hidden">
      <table class="w-full text-sm">
        <thead>
          <tr
            class="border-b border-gray-200 text-left text-gray-500 dark:border-gray-700 dark:text-gray-400"
          >
            <th class="p-3 font-medium">{{ t('job.type') }}</th>
            <th class="p-3 font-medium">{{ t('catalog.tabs.data') }}</th>
            <th class="p-3 font-medium">{{ t('catalog.tabs.metadata') }}</th>
            <th class="p-3 font-medium">{{ t('jobs.title') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="row in typeRows"
            :key="row.jobType"
            class="border-b border-gray-100 align-top last:border-0 dark:border-gray-800"
          >
            <td class="p-3">
              <code class="code">{{ row.jobType }}</code>
            </td>
            <td class="p-3">
              <div class="flex flex-wrap gap-1">
                <span v-for="key in row.dataKeys" :key="key" class="chip font-mono">{{ key }}</span>
              </div>
            </td>
            <td class="p-3">
              <div class="flex flex-wrap gap-1">
                <span v-for="key in row.metadataKeys" :key="key" class="chip font-mono">{{
                  key
                }}</span>
              </div>
            </td>
            <td class="p-3">
              <div class="flex flex-wrap gap-1">
                <button
                  v-for="job in row.jobs"
                  :key="job.jobId"
                  class="chip text-left hover:bg-blue-100 dark:hover:bg-blue-900/30"
                  @click="openEditor(job)"
                >
                  {{ job.displayName }}
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-if="!typeRows.length" class="p-6 text-center text-sm text-gray-400">
        {{ t('catalog.empty') }}
      </p>
    </div>
  </div>
</template>
