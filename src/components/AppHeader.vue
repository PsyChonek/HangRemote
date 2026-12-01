<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { useDarkMode } from '@/composables/useDarkMode';

defineProps<{
  title: string;
  error?: string | null;
  sticky?: boolean;
  /** Shows a red bar so nobody mistakes production for test. */
  production?: boolean;
}>();

const emit = defineEmits<{
  'dismiss-error': [];
}>();

const { t } = useI18n();
const { dark, toggle } = useDarkMode();
</script>

<template>
  <header
    :class="[
      'bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 px-6 py-3',
      sticky ? 'sticky top-0 z-40' : '',
      production ? 'border-t-4 border-t-red-500 dark:border-t-red-500' : '',
    ]"
  >
    <div class="flex items-center gap-6">
      <span class="text-lg font-semibold text-gray-800 dark:text-gray-100">{{ title }}</span>

      <slot name="nav" />

      <span
        v-if="production"
        class="rounded bg-red-100 px-2 py-0.5 text-xs font-bold tracking-wide text-red-600 uppercase dark:bg-red-900/40 dark:text-red-400"
        >{{ t('header.production') }}</span
      >

      <div class="ml-auto flex items-center gap-3">
        <slot name="controls" />

        <button
          class="p-1.5 rounded transition-colors text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700"
          :title="dark ? t('header.lightMode') : t('header.darkMode')"
          @click="toggle"
        >
          <svg v-if="dark" class="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
            <path
              d="M10 2a1 1 0 011 1v1a1 1 0 11-2 0V3a1 1 0 011-1zm4 8a4 4 0 11-8 0 4 4 0 018 0zm-.464 4.95l.707.707a1 1 0 001.414-1.414l-.707-.707a1 1 0 00-1.414 1.414zm2.12-10.607a1 1 0 010 1.414l-.706.707a1 1 0 11-1.414-1.414l.707-.707a1 1 0 011.414 0zM17 11a1 1 0 100-2h-1a1 1 0 100 2h1zm-7 4a1 1 0 011 1v1a1 1 0 11-2 0v-1a1 1 0 011-1zM5.05 6.464A1 1 0 106.465 5.05l-.708-.707a1 1 0 00-1.414 1.414l.707.707zm1.414 8.486l-.707.707a1 1 0 01-1.414-1.414l.707-.707a1 1 0 011.414 1.414zM4 11a1 1 0 100-2H3a1 1 0 000 2h1z"
            />
          </svg>
          <svg v-else class="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
            <path d="M17.293 13.293A8 8 0 016.707 2.707a8.001 8.001 0 1010.586 10.586z" />
          </svg>
        </button>
      </div>
    </div>
  </header>

  <div
    v-if="error"
    class="bg-red-50 dark:bg-red-900/30 border-b border-red-200 dark:border-red-800 px-6 py-2 flex items-center justify-between"
  >
    <span class="text-sm text-red-700 dark:text-red-400">{{ error }}</span>
    <button
      class="text-red-400 hover:text-red-600 dark:text-red-500 dark:hover:text-red-300 text-sm"
      @click="emit('dismiss-error')"
    >
      {{ t('common.dismiss') }}
    </button>
  </div>
</template>
