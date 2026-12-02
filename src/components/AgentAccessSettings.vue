<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useAgentBridge } from '@/composables/useAgentBridge';
import ConfirmDialog from '@/components/ConfirmDialog.vue';

const { t, locale } = useI18n();
const {
  status,
  statusError,
  busy,
  agentActivity,
  refreshStatus,
  setEnabled,
  setPort,
  regenerateToken,
  setAutoApprove,
} = useAgentBridge();

const portDraft = ref('');
const portError = ref(false);
const copied = ref(false);
const confirmingRegenerate = ref(false);

watch(
  () => status.value?.port,
  (port) => {
    if (port) portDraft.value = String(port);
  },
  { immediate: true },
);

// The command carries the token; show it masked and copy the real one.
const maskedCommand = computed(
  () => status.value?.claudeCommand?.replace(/Bearer [^"\s]+/, 'Bearer ***') ?? null,
);

const tools = computed(() =>
  [...(status.value?.tools ?? [])].sort(
    (a, b) =>
      Number(a.access === 'write') - Number(b.access === 'write') || a.name.localeCompare(b.name),
  ),
);

const recent = computed(() => agentActivity.value.recent);

async function applyPort() {
  const port = Number(portDraft.value);
  portError.value = !Number.isInteger(port) || port < 1024 || port > 65535;
  if (!portError.value && port !== status.value?.port) await setPort(port);
}

async function copyCommand() {
  if (!status.value?.claudeCommand) return;
  await navigator.clipboard.writeText(status.value.claudeCommand);
  copied.value = true;
  setTimeout(() => {
    copied.value = false;
  }, 1500);
}

async function confirmRegenerate() {
  confirmingRegenerate.value = false;
  await regenerateToken();
}

function time(ms: number) {
  return new Intl.DateTimeFormat(locale.value, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(ms));
}

const outcomeClass = {
  ok: 'text-green-600 dark:text-green-400',
  error: 'text-red-600 dark:text-red-400',
  denied: 'text-amber-600 dark:text-amber-400',
} as const;

onMounted(refreshStatus);
</script>

<template>
  <section>
    <h2 class="mb-3 text-base font-semibold text-gray-800 dark:text-gray-100">
      {{ t('agent.title') }}
    </h2>
    <p class="mb-3 text-sm text-gray-500 dark:text-gray-400">{{ t('agent.intro') }}</p>

    <p v-if="!status && statusError" class="card p-4 text-sm text-red-600 dark:text-red-400">
      {{ t('agent.unavailable', { error: statusError }) }}
    </p>

    <div v-else-if="status" class="card divide-y divide-gray-100 text-sm dark:divide-gray-700">
      <div class="flex flex-wrap items-center gap-4 p-4">
        <label class="flex items-center gap-2 font-medium text-gray-700 dark:text-gray-300">
          <input
            type="checkbox"
            :checked="status.enabled"
            :disabled="busy"
            @change="setEnabled(($event.target as HTMLInputElement).checked)"
          />
          {{ t('agent.enable') }}
        </label>
        <span
          v-if="status.running"
          class="inline-flex items-center gap-1.5 text-green-600 dark:text-green-400"
        >
          <span class="h-1.5 w-1.5 rounded-full bg-green-500" />
          {{ t('agent.running', { port: status.port }) }}
        </span>
        <span v-else-if="status.enabled && status.error" class="text-red-600 dark:text-red-400">
          {{ t('agent.notRunning', { error: status.error }) }}
        </span>
        <span v-else class="text-gray-400">{{ t('agent.off') }}</span>

        <form class="ml-auto flex items-center gap-1" @submit.prevent="applyPort">
          <label for="agent-port" class="text-gray-500 dark:text-gray-400">{{
            t('agent.port')
          }}</label>
          <input
            id="agent-port"
            v-model="portDraft"
            type="number"
            min="1024"
            max="65535"
            class="input-sm w-24"
          />
          <button type="submit" class="btn" :disabled="busy">{{ t('agent.applyPort') }}</button>
        </form>
      </div>
      <p v-if="portError" class="px-4 py-2 text-red-600 dark:text-red-400">
        {{ t('agent.portInvalid') }}
      </p>
      <p v-if="statusError" class="px-4 py-2 text-red-600 dark:text-red-400">{{ statusError }}</p>

      <div v-if="maskedCommand" class="space-y-2 p-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="font-medium text-gray-700 dark:text-gray-300">{{ t('agent.connect') }}</span>
          <div class="flex gap-2">
            <button class="btn" @click="copyCommand">
              {{ copied ? t('agent.copied') : t('agent.copy') }}
            </button>
            <button class="btn" :disabled="busy" @click="confirmingRegenerate = true">
              {{ t('agent.regenerate') }}
            </button>
          </div>
        </div>
        <code class="code block text-xs break-all">{{ maskedCommand }}</code>
        <p class="text-xs text-gray-400">{{ t('agent.connectHint') }}</p>
      </div>

      <div class="p-4">
        <p class="mb-2 font-medium text-gray-700 dark:text-gray-300">{{ t('agent.tools') }}</p>
        <table class="w-full text-sm">
          <tbody>
            <tr
              v-for="tool in tools"
              :key="tool.name"
              class="border-t border-gray-100 align-top first:border-t-0 dark:border-gray-700"
            >
              <td class="py-1.5 pr-3 font-mono text-xs whitespace-nowrap">{{ tool.name }}</td>
              <td class="py-1.5 pr-3">
                <span
                  class="chip"
                  :class="
                    tool.access === 'write'
                      ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400'
                      : ''
                  "
                  >{{ tool.access === 'write' ? t('agent.write') : t('agent.read') }}</span
                >
              </td>
              <td class="py-1.5 text-right whitespace-nowrap">
                <label
                  v-if="tool.access === 'write'"
                  class="inline-flex items-center gap-1.5 text-xs text-gray-600 dark:text-gray-400"
                >
                  <input
                    type="checkbox"
                    :checked="tool.autoApprove"
                    :disabled="busy"
                    @change="setAutoApprove(tool.name, ($event.target as HTMLInputElement).checked)"
                  />
                  {{ t('agent.autoApprove') }}
                </label>
              </td>
            </tr>
          </tbody>
        </table>
        <p class="mt-2 text-xs text-gray-400">{{ t('agent.autoApproveHint') }}</p>
      </div>

      <div class="p-4">
        <p class="mb-2 font-medium text-gray-700 dark:text-gray-300">{{ t('agent.activity') }}</p>
        <p v-if="!recent.length" class="text-gray-400">{{ t('agent.noActivity') }}</p>
        <ul v-else class="space-y-1">
          <li v-for="entry in recent" :key="entry.id" class="flex gap-3 text-xs">
            <span class="shrink-0 text-gray-400 tabular-nums">{{ time(entry.timestampMs) }}</span>
            <span class="shrink-0 font-mono">{{ entry.tool }}</span>
            <span class="shrink-0" :class="outcomeClass[entry.outcome]">{{
              t(`agent.outcome.${entry.outcome}`)
            }}</span>
            <span class="min-w-0 truncate text-gray-500" :title="entry.error ?? entry.args">{{
              entry.error ?? entry.args
            }}</span>
          </li>
        </ul>
      </div>
    </div>

    <ConfirmDialog
      :visible="confirmingRegenerate"
      :message="t('agent.confirmRegenerate')"
      :confirm-label="t('agent.regenerate')"
      @confirm="confirmRegenerate"
      @cancel="confirmingRegenerate = false"
    />
  </section>
</template>
