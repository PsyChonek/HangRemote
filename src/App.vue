<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { openUrl } from '@tauri-apps/plugin-opener';
import '@/composables/useDarkMode';
import { useApi } from '@/composables/useApi';
import { usePlugins } from '@/composables/usePlugins';
import { useJobEditor } from '@/composables/useJobEditor';
import { useUpdates } from '@/composables/useUpdates';
import { useAgentBridge, type PendingConfirm } from '@/composables/useAgentBridge';
import AppSidebar from '@/components/AppSidebar.vue';
import JobFormModal from '@/components/JobFormModal.vue';
import ConfirmDialog from '@/components/ConfirmDialog.vue';
import AgentActivityIndicator from '@/components/AgentActivityIndicator.vue';

const { t } = useI18n();
const { error } = useApi();
const { activePlugin, activeEnv, reload } = usePlugins();
const { editorOpen, editingJob, closeEditor } = useJobEditor();
const { update, dismissed, checkForUpdate } = useUpdates();
const { currentConfirm, answerConfirm, startAgentBridge } = useAgentBridge();
const shownConfirms = computed(() => (currentConfirm.value ? [currentConfirm.value] : []));

function confirmMessage(pending: PendingConfirm) {
  return `${t('agent.confirm.prompt', { tool: pending.request.tool })}\n\n${pending.request.summary}`;
}

onMounted(() => {
  reload();
  checkForUpdate();
  startAgentBridge();
});
</script>

<template>
  <div
    class="flex h-screen overflow-hidden bg-gray-50 text-gray-900 dark:bg-gray-900 dark:text-gray-100"
  >
    <AppSidebar />

    <div class="flex min-w-0 flex-1 flex-col">
      <div
        v-if="activeEnv?.production"
        class="flex items-center gap-2 border-b border-red-200 bg-red-50 px-6 py-1.5 text-xs font-semibold tracking-wide text-red-700 uppercase dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400"
      >
        <span class="h-1.5 w-1.5 rounded-full bg-red-500" />
        {{ t('header.production') }}
        <span class="font-normal tracking-normal normal-case opacity-80"
          >{{ activePlugin?.name }} / {{ activeEnv.name }}</span
        >
      </div>

      <div
        v-if="error"
        class="flex items-center justify-between gap-4 border-b border-red-200 bg-red-50 px-6 py-2 text-sm text-red-700 dark:border-red-800 dark:bg-red-900/30 dark:text-red-400"
      >
        <span class="min-w-0 break-words">{{ error }}</span>
        <button class="shrink-0 text-red-500 hover:text-red-700" @click="error = null">
          {{ t('common.dismiss') }}
        </button>
      </div>

      <div
        v-if="update?.available && !dismissed"
        class="flex items-center justify-between gap-4 border-b border-blue-200 bg-blue-50 px-6 py-2 text-sm text-blue-700 dark:border-blue-800 dark:bg-blue-900/30 dark:text-blue-300"
      >
        <span>
          {{ t('updates.available', { version: update.latest }) }}
          <span class="text-xs opacity-75"
            >{{ t('updates.winget') }} <code>winget upgrade PsyChonek.HangRemote</code></span
          >
        </span>
        <span class="flex shrink-0 gap-3">
          <button class="font-medium underline" @click="openUrl(update.url)">
            {{ t('updates.download') }}
          </button>
          <button class="opacity-75" @click="dismissed = true">{{ t('common.dismiss') }}</button>
        </span>
      </div>

      <main class="flex-1 overflow-auto px-6 py-5">
        <router-view />
      </main>
    </div>

    <JobFormModal :visible="editorOpen" :job="editingJob" @close="closeEditor" />

    <!-- Shows what an AI agent is doing in the app right now. -->
    <AgentActivityIndicator />

    <!-- An AI agent asks to run a write tool. On production the user types the environment name.
         v-for with a key remounts the dialog per request and binds the answer to the id of the
         request that was rendered, never to whatever is current when the click lands. -->
    <ConfirmDialog
      v-for="pending in shownConfirms"
      :key="pending.id"
      visible
      :danger="pending.env?.production || pending.request.tool === 'delete_job'"
      :message="confirmMessage(pending)"
      :confirm-label="t('agent.confirm.allow')"
      :require-text="pending.env?.production ? pending.env.name : null"
      @confirm="answerConfirm(pending.id, true)"
      @cancel="answerConfirm(pending.id, false)"
    />
  </div>
</template>
