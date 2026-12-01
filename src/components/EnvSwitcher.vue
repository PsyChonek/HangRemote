<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { openUrl } from '@tauri-apps/plugin-opener';
import { usePlugins } from '@/composables/usePlugins';
import type { EnvironmentColor, PluginEnvironment } from '@/types';

const { t } = useI18n();
const { plugins, activePlugin, activeEnv, select } = usePlugins();

// Literal class names so Tailwind keeps them.
const ACTIVE: Record<EnvironmentColor, string> = {
  gray: 'bg-gray-500 text-white',
  blue: 'bg-blue-500 text-white',
  green: 'bg-green-500 text-white',
  amber: 'bg-amber-500 text-white',
  red: 'bg-red-500 text-white',
  purple: 'bg-purple-500 text-white',
};

function activeClass(env: PluginEnvironment) {
  return ACTIVE[env.color ?? (env.production ? 'red' : 'blue')];
}
</script>

<template>
  <div v-if="activePlugin" class="flex items-center gap-2">
    <button
      v-if="activeEnv?.dashboardUrl"
      class="btn"
      :title="activeEnv.dashboardUrl"
      @click="openUrl(activeEnv.dashboardUrl)"
    >
      {{ t('header.dashboard') }}
    </button>
    <select
      v-if="plugins.length > 1"
      :value="activePlugin.id"
      class="input-sm"
      :aria-label="t('header.plugin')"
      @change="select(($event.target as HTMLSelectElement).value)"
    >
      <option v-for="p in plugins" :key="p.id" :value="p.id">{{ p.name }}</option>
    </select>
    <span v-else class="text-sm text-gray-500 dark:text-gray-400">{{ activePlugin.name }}</span>
    <div class="flex items-center gap-1 rounded-lg bg-gray-100 p-1 dark:bg-gray-700">
      <button
        v-for="env in activePlugin.environments"
        :key="env.id"
        class="rounded-md px-3 py-1.5 text-sm font-medium transition-colors"
        :class="
          activeEnv?.id === env.id
            ? `${activeClass(env)} shadow-sm`
            : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'
        "
        :title="env.baseUrl"
        @click="select(activePlugin.id, env.id)"
      >
        {{ env.name }}
      </button>
    </div>
  </div>
</template>
