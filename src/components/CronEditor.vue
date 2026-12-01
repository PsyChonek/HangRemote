<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  PAUSED_CRON,
  buildCron,
  defaultBuilder,
  describeCron,
  parseCron,
  previewCron,
  type CronBuilder,
  type CronMode,
} from '@/lib/cron';
import { formatDateTime, relativeTime } from '@/lib/format';

const props = defineProps<{ timeZoneId: string }>();
const model = defineModel<string>({ required: true });

const { t, locale } = useI18n();

const MODES: CronMode[] = ['minutes', 'hours', 'daily', 'weekly', 'monthly'];
const MINUTE_STEPS = [1, 2, 5, 10, 15, 20, 30];
const HOUR_STEPS = [1, 2, 3, 4, 6, 8, 12];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
const PRESETS = [
  { key: 'every5', cron: '*/5 * * * *' },
  { key: 'hourly', cron: '0 * * * *' },
  { key: 'nightly', cron: '0 3 * * *' },
  { key: 'weekdays', cron: '0 8 * * 1,2,3,4,5' },
  { key: 'monthly', cron: '0 3 1 * *' },
];

const builder = ref<CronBuilder | null>(parseCron(model.value));

function sameSchedule(a: CronBuilder | null, b: CronBuilder | null) {
  return JSON.stringify(a) === JSON.stringify(b);
}

// Text is the source of truth. The builder only writes back when it describes a different
// schedule, so hand-typed forms like "1-5" are not rewritten while typing.
watch(model, (value) => {
  const parsed = parseCron(value);
  if (!sameSchedule(parsed, builder.value)) builder.value = parsed;
});

watch(
  builder,
  (b) => {
    if (b && !sameSchedule(parseCron(model.value), b)) model.value = buildCron(b);
  },
  { deep: true },
);

const mode = computed(() => builder.value?.mode ?? 'custom');

function setMode(next: CronMode | 'custom') {
  builder.value = next === 'custom' ? null : defaultBuilder(next);
}

// 24-hour pickers; a native time input would follow the OS locale and show AM/PM.
const hour = computed({
  get: () => (builder.value && 'hour' in builder.value ? builder.value.hour : 0),
  set: (value: number) => {
    if (builder.value && 'hour' in builder.value) builder.value.hour = value;
  },
});

const minute = computed({
  get: () => (builder.value && 'minute' in builder.value ? builder.value.minute : 0),
  set: (value: number) => {
    if (builder.value && 'minute' in builder.value) builder.value.minute = value;
  },
});

const pad = (n: number) => String(n).padStart(2, '0');

function toggleDay(day: number) {
  const b = builder.value;
  if (b?.mode !== 'weekly') return;
  b.days = b.days.includes(day) ? b.days.filter((d) => d !== day) : [...b.days, day];
}

function dayName(day: number) {
  // 2023-01-01 was a Sunday, so day N of that week has weekday N.
  return new Intl.DateTimeFormat(locale.value, { weekday: 'short' }).format(
    new Date(2023, 0, 1 + day),
  );
}

const isPaused = computed(() => model.value.trim() === PAUSED_CRON);
const description = computed(() => describeCron(model.value, locale.value));
const preview = computed(() => previewCron(model.value, props.timeZoneId, 5));

const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const previewZone = computed(() => preview.value.timeZone ?? 'UTC');

// Only show "your time" when it actually differs, e.g. Budapest and Prague never do.
const showLocal = computed(() =>
  preview.value.runs.some((run) => formatRun(run, previewZone.value) !== formatRun(run, localZone)),
);

function formatRun(date: Date, timeZone: string) {
  return formatDateTime(date, locale.value, timeZone);
}
</script>

<template>
  <div class="space-y-3 rounded-md border border-gray-200 p-3 dark:border-gray-700">
    <div class="flex flex-wrap gap-1">
      <button
        v-for="m in [...MODES, 'custom' as const]"
        :key="m"
        type="button"
        class="rounded-md px-2.5 py-1 text-xs font-medium transition-colors"
        :class="
          mode === m
            ? 'bg-blue-500 text-white'
            : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600'
        "
        @click="setMode(m)"
      >
        {{ t(`cron.modes.${m}`) }}
      </button>
    </div>

    <div
      v-if="builder"
      class="flex flex-wrap items-center gap-2 text-sm text-gray-700 dark:text-gray-300"
    >
      <template v-if="builder.mode === 'minutes'">
        <span>{{ t('cron.every') }}</span>
        <select v-model.number="builder.every" class="input-sm">
          <option v-for="n in MINUTE_STEPS" :key="n" :value="n">{{ n }}</option>
        </select>
        <span>{{ t('cron.minutesUnit') }}</span>
      </template>

      <template v-else-if="builder.mode === 'hours'">
        <span>{{ t('cron.every') }}</span>
        <select v-model.number="builder.every" class="input-sm">
          <option v-for="n in HOUR_STEPS" :key="n" :value="n">{{ n }}</option>
        </select>
        <span>{{ t('cron.hoursAtMinute') }}</span>
        <input
          v-model.number="builder.minute"
          type="number"
          min="0"
          max="59"
          class="input-sm w-16"
        />
      </template>

      <template v-else>
        <template v-if="builder.mode === 'weekly'">
          <div class="flex gap-1">
            <button
              v-for="day in WEEK_ORDER"
              :key="day"
              type="button"
              class="w-10 rounded py-1 text-xs font-medium transition-colors"
              :class="
                builder.days.includes(day)
                  ? 'bg-blue-500 text-white'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-300'
              "
              @click="toggleDay(day)"
            >
              {{ dayName(day) }}
            </button>
          </div>
        </template>
        <template v-if="builder.mode === 'monthly'">
          <span>{{ t('cron.onDay') }}</span>
          <select v-model.number="builder.day" class="input-sm">
            <option v-for="n in 31" :key="n" :value="n">{{ n }}.</option>
          </select>
        </template>
        <span>{{ t('cron.at') }}</span>
        <span class="inline-flex items-center gap-1">
          <select v-model.number="hour" class="input-sm font-mono" :aria-label="t('cron.hour')">
            <option v-for="h in 24" :key="h" :value="h - 1">{{ pad(h - 1) }}</option>
          </select>
          <span class="font-mono">:</span>
          <select v-model.number="minute" class="input-sm font-mono" :aria-label="t('cron.minute')">
            <option v-for="m in 60" :key="m" :value="m - 1">{{ pad(m - 1) }}</option>
          </select>
        </span>
        <span
          v-if="builder.mode === 'monthly' && builder.day > 28"
          class="text-xs text-amber-600 dark:text-amber-400"
        >
          {{ t('cron.shortMonthsSkipped') }}
        </span>
      </template>
    </div>

    <div class="flex flex-wrap items-center gap-1.5">
      <span class="mr-1 text-xs text-gray-400">{{ t('cron.presets') }}</span>
      <button
        v-for="p in PRESETS"
        :key="p.key"
        type="button"
        class="rounded-full border border-gray-200 px-2.5 py-0.5 text-xs text-gray-600 transition-colors hover:border-blue-400 hover:text-blue-600 dark:border-gray-600 dark:text-gray-300 dark:hover:border-blue-400 dark:hover:text-blue-400"
        @click="model = p.cron"
      >
        {{ t(`cron.preset.${p.key}`) }}
      </button>
    </div>

    <div>
      <input
        v-model="model"
        required
        spellcheck="false"
        class="input font-mono"
        :aria-label="t('job.cron')"
        placeholder="*/5 * * * *"
      />
      <p class="mt-1 text-xs text-gray-400">{{ t('cron.syntaxHint') }}</p>
    </div>

    <div class="text-sm">
      <p v-if="isPaused" class="font-medium text-yellow-600 dark:text-yellow-400">
        {{ t('cron.pausedNever') }}
      </p>
      <p v-else-if="preview.error" class="text-red-600 dark:text-red-400">
        {{ t('cron.invalid') }}: {{ preview.error }}
      </p>
      <template v-else>
        <p v-if="description" class="font-medium text-gray-800 dark:text-gray-200">
          {{ description }}
        </p>
        <p v-if="preview.timeZone === null" class="mt-1 text-xs text-amber-600 dark:text-amber-400">
          {{ t('cron.unknownZone', { zone: timeZoneId }) }}
        </p>
        <p v-if="!preview.runs.length" class="mt-1 text-gray-500">{{ t('cron.noRuns') }}</p>
        <table v-else class="mt-2 w-full text-xs">
          <thead>
            <tr class="text-left text-gray-400">
              <th class="pb-1 font-medium">{{ t('cron.nextRuns') }} ({{ previewZone }})</th>
              <th v-if="showLocal" class="pb-1 font-medium">
                {{ t('cron.localTime') }} ({{ localZone }})
              </th>
              <th class="pb-1" />
            </tr>
          </thead>
          <tbody class="text-gray-700 dark:text-gray-300">
            <tr v-for="run in preview.runs" :key="run.getTime()">
              <td class="py-0.5 pr-3 tabular-nums">
                {{ formatRun(run, previewZone) }}
              </td>
              <td v-if="showLocal" class="py-0.5 pr-3 tabular-nums">
                {{ formatRun(run, localZone) }}
              </td>
              <td class="py-0.5 text-gray-400">{{ relativeTime(run, locale) }}</td>
            </tr>
          </tbody>
        </table>
      </template>
    </div>
  </div>
</template>
