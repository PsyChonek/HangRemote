<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { openUrl } from '@tauri-apps/plugin-opener';
import { usePlugins } from '@/composables/usePlugins';
import { useDarkMode } from '@/composables/useDarkMode';
import AgentAccessBadge from '@/components/AgentAccessBadge.vue';
import type { EnvironmentColor, PluginEnvironment } from '@/types';

const { t } = useI18n();
const { plugins, activePlugin, activeEnv, select } = usePlugins();
const { dark, toggle } = useDarkMode();

// Literal class names so Tailwind keeps them.
const DOT: Record<EnvironmentColor, string> = {
  gray: 'bg-gray-400',
  blue: 'bg-blue-500',
  green: 'bg-green-500',
  amber: 'bg-amber-500',
  red: 'bg-red-500',
  purple: 'bg-purple-500',
};

function color(env: PluginEnvironment): EnvironmentColor {
  return env.color ?? (env.production ? 'red' : 'blue');
}

const NAV = [
  {
    to: '/',
    name: 'home',
    label: 'nav.jobs',
    icon: 'M3.75 12h16.5m-16.5 3.75h16.5M3.75 19.5h16.5M5.625 4.5h12.75a1.875 1.875 0 0 1 0 3.75H5.625a1.875 1.875 0 0 1 0-3.75Z',
  },
  {
    to: '/catalog',
    name: 'catalog',
    label: 'nav.catalog',
    icon: 'M12 6.042A8.967 8.967 0 0 0 6 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 0 1 6 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 0 1 6-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0 0 18 18a8.967 8.967 0 0 0-6 2.292m0-14.25v14.25',
  },
  {
    to: '/log',
    name: 'log',
    label: 'nav.log',
    icon: 'M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z',
  },
  {
    to: '/settings',
    name: 'settings',
    label: 'nav.settings',
    icon: 'M10.5 6h9.75M10.5 6a1.5 1.5 0 1 1-3 0m3 0a1.5 1.5 0 1 0-3 0M3.75 6H7.5m3 12h9.75m-9.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-3.75 0H7.5m9-6h3.75m-3.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-9.75 0h9.75',
  },
];

const EXTERNAL_ICON =
  'M13.5 6H5.25A2.25 2.25 0 0 0 3 8.25v10.5A2.25 2.25 0 0 0 5.25 21h10.5A2.25 2.25 0 0 0 18 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25';
</script>

<template>
  <aside
    class="flex w-56 shrink-0 flex-col border-r border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-950"
  >
    <div class="flex items-center gap-2.5 px-4 pt-4 pb-5">
      <img src="/icon.png" alt="" class="h-7 w-7 rounded-md" />
      <span class="text-base font-semibold text-gray-900 dark:text-gray-50">HangRemote</span>
    </div>

    <div v-if="activePlugin" class="px-3">
      <select
        v-if="plugins.length > 1"
        :value="activePlugin.id"
        class="input-sm mb-2 w-full"
        :aria-label="t('header.plugin')"
        @change="select(($event.target as HTMLSelectElement).value)"
      >
        <option v-for="p in plugins" :key="p.id" :value="p.id">{{ p.name }}</option>
      </select>
      <p v-else class="mb-1 px-2 text-[11px] font-semibold tracking-wider text-gray-400 uppercase">
        {{ activePlugin.name }}
      </p>

      <div class="space-y-0.5">
        <button
          v-for="env in activePlugin.environments"
          :key="env.id"
          class="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm transition-colors"
          :class="
            activeEnv?.id === env.id
              ? 'bg-gray-100 font-medium text-gray-900 dark:bg-gray-800 dark:text-gray-50'
              : 'text-gray-600 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-gray-900'
          "
          :title="env.baseUrl"
          @click="select(activePlugin.id, env.id)"
        >
          <span
            class="h-2 w-2 shrink-0 rounded-full"
            :class="[DOT[color(env)], activeEnv?.id === env.id ? '' : 'opacity-50']"
          />
          <span class="truncate">{{ env.name }}</span>
          <span
            v-if="env.production"
            class="ml-auto rounded bg-red-100 px-1 text-[10px] font-semibold text-red-600 uppercase dark:bg-red-500/15 dark:text-red-400"
            >prod</span
          >
        </button>
      </div>
    </div>

    <nav class="mt-5 space-y-0.5 border-t border-gray-100 px-3 pt-4 dark:border-gray-800">
      <router-link
        v-for="item in NAV"
        :key="item.name"
        :to="item.to"
        class="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition-colors"
        :class="
          $route.name === item.name
            ? 'bg-blue-50 font-medium text-blue-700 dark:bg-blue-500/10 dark:text-blue-400'
            : 'text-gray-600 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-gray-900'
        "
      >
        <svg
          class="h-[18px] w-[18px] shrink-0"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          stroke-width="1.6"
        >
          <path stroke-linecap="round" stroke-linejoin="round" :d="item.icon" />
        </svg>
        {{ t(item.label) }}
      </router-link>
    </nav>

    <div class="mt-auto space-y-0.5 border-t border-gray-100 p-3 dark:border-gray-800">
      <AgentAccessBadge />
      <button
        v-if="activeEnv?.dashboardUrl"
        class="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-sm text-gray-600 transition-colors hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-gray-900"
        :title="activeEnv.dashboardUrl"
        @click="openUrl(activeEnv.dashboardUrl)"
      >
        <svg
          class="h-[18px] w-[18px]"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          stroke-width="1.6"
        >
          <path stroke-linecap="round" stroke-linejoin="round" :d="EXTERNAL_ICON" />
        </svg>
        {{ t('header.dashboard') }}
      </button>
      <button
        class="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-sm text-gray-600 transition-colors hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-gray-900"
        @click="toggle"
      >
        <svg v-if="dark" class="h-[18px] w-[18px]" fill="currentColor" viewBox="0 0 20 20">
          <path
            d="M10 2a1 1 0 011 1v1a1 1 0 11-2 0V3a1 1 0 011-1zm4 8a4 4 0 11-8 0 4 4 0 018 0zm-.464 4.95l.707.707a1 1 0 001.414-1.414l-.707-.707a1 1 0 00-1.414 1.414zm2.12-10.607a1 1 0 010 1.414l-.706.707a1 1 0 11-1.414-1.414l.707-.707a1 1 0 011.414 0zM17 11a1 1 0 100-2h-1a1 1 0 100 2h1zm-7 4a1 1 0 011 1v1a1 1 0 11-2 0v-1a1 1 0 011-1zM5.05 6.464A1 1 0 106.465 5.05l-.708-.707a1 1 0 00-1.414 1.414l.707.707zm1.414 8.486l-.707.707a1 1 0 01-1.414-1.414l.707-.707a1 1 0 011.414 1.414zM4 11a1 1 0 100-2H3a1 1 0 000 2h1z"
          />
        </svg>
        <svg v-else class="h-[18px] w-[18px]" fill="currentColor" viewBox="0 0 20 20">
          <path d="M17.293 13.293A8 8 0 016.707 2.707a8.001 8.001 0 1010.586 10.586z" />
        </svg>
        {{ dark ? t('header.lightMode') : t('header.darkMode') }}
      </button>
    </div>
  </aside>
</template>
