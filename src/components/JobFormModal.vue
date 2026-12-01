<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useApi } from '@/composables/useApi';
import { isValidCron } from '@/lib/cron';
import { TIME_ZONE_SUGGESTIONS } from '@/lib/timezones';
import CronEditor from '@/components/CronEditor.vue';
import type {
  JobDataItem,
  MetadataItem,
  MetadataOption,
  RecurringJob,
  ValidationMessage,
} from '@/types';

const props = defineProps<{
  visible: boolean;
  job?: RecurringJob | null;
}>();

const emit = defineEmits<{
  close: [];
}>();

const { t } = useI18n();
const { jobs, metadataOptions, createJob, updateJob, updateJobData, validationMessages } = useApi();

const displayName = ref('');
const jobType = ref('');
const cronExpression = ref('');
const timeZoneId = ref('UTC');
const data = ref<JobDataItem[]>([]);
const metadata = ref<MetadataItem[]>([]);
const saving = ref(false);
const formErrors = ref<ValidationMessage[] | null>(null);
const draftLoaded = ref(false);
const draftSaved = ref(false);

const DRAFT_KEY = 'hangremote.jobDraft';

function setForm(source: Partial<RecurringJob> | null) {
  displayName.value = source?.displayName || '';
  jobType.value = source?.jobType || '';
  cronExpression.value = source?.cronExpression || '';
  timeZoneId.value = source?.timeZoneId || 'UTC';
  data.value = source?.data?.map((d) => ({ ...d })) || [];
  metadata.value = source?.metadata?.map((m) => ({ ...m })) || [];
}

function saveDraft() {
  localStorage.setItem(
    DRAFT_KEY,
    JSON.stringify({
      displayName: displayName.value,
      jobType: jobType.value,
      cronExpression: cronExpression.value,
      timeZoneId: timeZoneId.value,
      data: data.value,
      metadata: metadata.value,
    }),
  );
  draftSaved.value = true;
  setTimeout(() => {
    draftSaved.value = false;
  }, 2000);
}

function loadDraft(): boolean {
  try {
    const draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
    if (!draft) return false;
    setForm(draft);
    return true;
  } catch {
    return false;
  }
}

function discardDraft() {
  localStorage.removeItem(DRAFT_KEY);
  draftLoaded.value = false;
  setForm(null);
}

watch(
  () => props.visible,
  (visible) => {
    formErrors.value = null;
    draftSaved.value = false;
    if (!visible) return;
    if (props.job) {
      draftLoaded.value = false;
      setForm(props.job);
    } else {
      draftLoaded.value = loadDraft();
      if (!draftLoaded.value) setForm(null);
    }
  },
);

// Suggestions come from the metadata endpoint and from what existing jobs already use.
const jobTypes = computed(() => [...new Set(jobs.value.map((j) => j.jobType))].sort());

const dataKeySuggestions = computed(() => {
  const sameType = jobs.value.filter((j) => j.jobType === jobType.value);
  const source = sameType.length ? sameType : jobs.value;
  return [...new Set(source.flatMap((j) => j.data?.map((d) => d.name) ?? []))].sort();
});

const metadataSuggestions = computed(() => {
  const used = jobs.value.flatMap((j) => j.metadata?.map((m) => m.name) ?? []);
  return [...new Set([...metadataOptions.value.map((o) => o.name), ...used])]
    .filter((name) => !name.startsWith('_'))
    .sort();
});

function optionFor(name: string): MetadataOption | undefined {
  return metadataOptions.value.find((o) => o.name === name);
}

function typeError(item: MetadataItem): string | null {
  const type = optionFor(item.name)?.valueType?.toLowerCase();
  const value = item.value.trim();
  if (!type || !value) return null;
  if (type === 'int' && !/^-?\d+$/.test(value)) return t('job.expectInt');
  if (type === 'bool' && !/^(true|false)$/i.test(value)) return t('job.expectBool');
  return null;
}

const cronValid = computed(() => isValidCron(cronExpression.value));
const hasTypeErrors = computed(() => metadata.value.some((m) => typeError(m)));

async function handleSubmit() {
  if (!cronValid.value || hasTypeErrors.value) return;
  saving.value = true;
  formErrors.value = null;
  const cleanData = data.value.filter((d) => d.name);
  const cleanMetadata = metadata.value.filter((m) => m.name);
  const payload = {
    displayName: displayName.value,
    jobType: jobType.value,
    cronExpression: cronExpression.value.trim(),
    timeZoneId: timeZoneId.value,
    data: cleanData,
    metadata: cleanMetadata,
  };

  let ok = props.job ? await updateJob(props.job.jobId, payload) : await createJob(payload);
  if (ok && props.job) {
    ok = await updateJobData({ jobId: props.job.jobId, data: cleanData, metadata: cleanMetadata });
  }
  saving.value = false;

  if (!ok) {
    formErrors.value = validationMessages.value?.length ? validationMessages.value : null;
    return;
  }
  localStorage.removeItem(DRAFT_KEY);
  emit('close');
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="visible"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm"
      @click.self="emit('close')"
      @keydown.esc="emit('close')"
    >
      <form
        class="card mx-4 flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden shadow-2xl"
        @submit.prevent="handleSubmit"
      >
        <div
          class="flex items-center justify-between border-b border-gray-200 px-6 py-4 dark:border-gray-700"
        >
          <h3 class="text-base font-semibold text-gray-900 dark:text-gray-50">
            {{ job ? t('job.editTitle') : t('job.newTitle') }}
          </h3>
          <span v-if="job" class="font-mono text-xs text-gray-400">#{{ job.jobId }}</span>
        </div>

        <div class="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
          <div
            v-if="draftLoaded"
            class="flex items-center justify-between rounded-md border border-amber-200 bg-amber-50 px-3 py-2 dark:border-amber-700 dark:bg-amber-900/20"
          >
            <span class="text-xs text-amber-700 dark:text-amber-400">{{
              t('job.draftRestored')
            }}</span>
            <button
              type="button"
              class="text-xs text-amber-600 underline dark:text-amber-400"
              @click="discardDraft"
            >
              {{ t('job.discard') }}
            </button>
          </div>

          <datalist id="job-types">
            <option v-for="type in jobTypes" :key="type" :value="type" />
          </datalist>
          <datalist id="time-zones">
            <option v-for="tz in TIME_ZONE_SUGGESTIONS" :key="tz" :value="tz" />
          </datalist>
          <datalist id="data-keys">
            <option v-for="key in dataKeySuggestions" :key="key" :value="key" />
          </datalist>
          <datalist id="metadata-keys">
            <option v-for="key in metadataSuggestions" :key="key" :value="key">
              {{ optionFor(key)?.description ?? '' }}
            </option>
          </datalist>

          <div class="grid grid-cols-2 gap-4">
            <div>
              <label class="label" for="job-name">{{ t('job.name') }}</label>
              <input id="job-name" v-model="displayName" required maxlength="100" class="input" />
            </div>
            <div>
              <label class="label" for="job-type">{{ t('job.type') }}</label>
              <input
                id="job-type"
                v-model="jobType"
                required
                list="job-types"
                class="input font-mono"
                placeholder="MyApp.Jobs.SomeJob"
              />
            </div>
          </div>

          <div>
            <div class="mb-1 flex items-end justify-between gap-4">
              <span class="label mb-0">{{ t('job.schedule') }}</span>
              <div class="flex items-center gap-2">
                <label class="text-xs text-gray-500" for="job-tz">{{ t('job.timeZone') }}</label>
                <input
                  id="job-tz"
                  v-model="timeZoneId"
                  list="time-zones"
                  class="input-sm w-72"
                  placeholder="UTC"
                />
              </div>
            </div>
            <CronEditor v-model="cronExpression" :time-zone-id="timeZoneId" />
          </div>

          <div>
            <div class="mb-2 flex items-center justify-between">
              <span class="label mb-0">{{ t('job.data') }}</span>
              <button
                type="button"
                class="link"
                @click="data.push({ name: '', value: '', jobDataType: 'get' })"
              >
                + {{ t('common.add') }}
              </button>
            </div>
            <div v-for="(item, index) in data" :key="index" class="mb-2 flex items-center gap-2">
              <input
                v-model="item.name"
                :placeholder="t('job.key')"
                list="data-keys"
                class="input-sm flex-1"
              />
              <input v-model="item.value" :placeholder="t('job.value')" class="input-sm flex-1" />
              <select v-model="item.jobDataType" class="input-sm">
                <option value="get">GET</option>
                <option value="post">POST</option>
              </select>
              <button
                type="button"
                class="px-1 text-sm text-red-400 hover:text-red-600"
                :aria-label="t('common.remove')"
                @click="data.splice(index, 1)"
              >
                x
              </button>
            </div>
          </div>

          <div>
            <div class="mb-2 flex items-center justify-between">
              <span class="label mb-0">{{ t('job.metadata') }}</span>
              <button type="button" class="link" @click="metadata.push({ name: '', value: '' })">
                + {{ t('common.add') }}
              </button>
            </div>
            <div v-for="(item, index) in metadata" :key="index" class="mb-2">
              <div class="flex items-center gap-2">
                <input
                  v-model="item.name"
                  :placeholder="t('job.key')"
                  list="metadata-keys"
                  class="input-sm flex-1"
                />
                <input
                  v-model="item.value"
                  :placeholder="optionFor(item.name)?.example ?? t('job.value')"
                  class="input-sm flex-1"
                  :class="typeError(item) ? 'border-red-400 dark:border-red-500' : ''"
                />
                <button
                  type="button"
                  class="px-1 text-sm text-red-400 hover:text-red-600"
                  :aria-label="t('common.remove')"
                  @click="metadata.splice(index, 1)"
                >
                  x
                </button>
              </div>
              <p v-if="typeError(item)" class="mt-0.5 text-xs text-red-500">
                {{ typeError(item) }}
              </p>
              <p v-else-if="optionFor(item.name)" class="mt-0.5 text-xs text-gray-400">
                <span class="font-mono">{{ optionFor(item.name)?.valueType }}</span>
                <template v-if="optionFor(item.name)?.defaultValue">
                  , {{ t('catalog.default') }} {{ optionFor(item.name)?.defaultValue }}</template
                >
                - {{ optionFor(item.name)?.description }}
              </p>
            </div>
          </div>

          <div
            v-if="formErrors?.length"
            class="rounded-md border border-red-200 bg-red-50 px-3 py-2 dark:border-red-700 dark:bg-red-900/20"
          >
            <p
              v-for="(msg, i) in formErrors"
              :key="i"
              class="text-sm text-red-600 dark:text-red-400"
            >
              {{ msg.property }}: {{ msg.displayName }}
            </p>
          </div>
        </div>

        <div
          class="flex items-center justify-between border-t border-gray-200 bg-gray-50 px-6 py-3 dark:border-gray-700 dark:bg-gray-800/80"
        >
          <button
            v-if="!job"
            type="button"
            class="btn"
            :class="draftSaved ? 'text-green-600 dark:text-green-400' : ''"
            @click="saveDraft"
          >
            {{ draftSaved ? t('job.draftSaved') : t('job.saveDraft') }}
          </button>
          <div v-else />

          <div class="flex gap-3">
            <button type="button" class="btn" @click="emit('close')">
              {{ t('common.cancel') }}
            </button>
            <button
              type="submit"
              :disabled="saving || !cronValid || hasTypeErrors"
              class="btn-primary"
            >
              {{ saving ? t('common.saving') : job ? t('common.save') : t('common.create') }}
            </button>
          </div>
        </div>
      </form>
    </div>
  </Teleport>
</template>
