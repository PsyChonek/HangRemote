<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { usePlugins } from '@/composables/usePlugins';
import JobList from '@/components/JobList.vue';

const { t } = useI18n();
const { activeEnv } = usePlugins();
</script>

<template>
  <JobList v-if="activeEnv" />
  <div v-else class="card mx-auto mt-12 max-w-lg p-8 text-center">
    <h2 class="mb-2 text-lg font-semibold text-gray-800 dark:text-gray-100">
      {{ t('onboarding.title') }}
    </h2>
    <p class="mb-6 text-sm text-gray-500 dark:text-gray-400">{{ t('onboarding.body') }}</p>
    <router-link to="/settings" class="btn-primary">{{ t('onboarding.cta') }}</router-link>
  </div>
</template>
