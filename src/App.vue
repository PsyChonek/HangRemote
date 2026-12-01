<script setup lang="ts">
import { onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { openUrl } from '@tauri-apps/plugin-opener';
import '@/composables/useDarkMode';
import { useApi } from '@/composables/useApi';
import { usePlugins } from '@/composables/usePlugins';
import { useJobEditor } from '@/composables/useJobEditor';
import { useUpdates } from '@/composables/useUpdates';
import AppHeader from '@/components/AppHeader.vue';
import EnvSwitcher from '@/components/EnvSwitcher.vue';
import JobFormModal from '@/components/JobFormModal.vue';

const { t } = useI18n();
const { error } = useApi();
const { activeEnv, reload } = usePlugins();
const { editorOpen, editingJob, closeEditor } = useJobEditor();
const { update, dismissed, checkForUpdate } = useUpdates();

const links = [
  { to: '/', name: 'home', label: 'nav.jobs' },
  { to: '/catalog', name: 'catalog', label: 'nav.catalog' },
  { to: '/settings', name: 'settings', label: 'nav.settings' },
  { to: '/log', name: 'log', label: 'nav.log' },
];

onMounted(() => {
  reload();
  checkForUpdate();
});
</script>

<template>
  <div class="min-h-screen bg-gray-50 dark:bg-gray-900">
    <AppHeader
      title="HangRemote"
      :error="error"
      :production="activeEnv?.production ?? false"
      sticky
      @dismiss-error="error = null"
    >
      <template #nav>
        <nav class="flex items-center gap-1">
          <router-link
            v-for="link in links"
            :key="link.name"
            :to="link.to"
            class="rounded-md px-3 py-1.5 text-sm font-medium transition-colors"
            :class="
              $route.name === link.name
                ? 'bg-gray-100 text-blue-600 dark:bg-gray-700 dark:text-blue-400'
                : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'
            "
          >
            {{ t(link.label) }}
          </router-link>
        </nav>
      </template>

      <template #controls>
        <EnvSwitcher />
      </template>
    </AppHeader>

    <div
      v-if="update?.available && !dismissed"
      class="flex items-center justify-between border-b border-blue-200 bg-blue-50 px-6 py-2 text-sm text-blue-700 dark:border-blue-800 dark:bg-blue-900/30 dark:text-blue-300"
    >
      <span>
        {{ t('updates.available', { version: update.latest }) }}
        <span class="text-xs opacity-75"
          >{{ t('updates.winget') }} <code>winget upgrade PsyChonek.HangRemote</code></span
        >
      </span>
      <span class="flex gap-3">
        <button class="font-medium underline" @click="openUrl(update.url)">
          {{ t('updates.download') }}
        </button>
        <button class="opacity-75" @click="dismissed = true">{{ t('common.dismiss') }}</button>
      </span>
    </div>

    <main class="p-6">
      <router-view />
    </main>

    <JobFormModal :visible="editorOpen" :job="editingJob" @close="closeEditor" />
  </div>
</template>
