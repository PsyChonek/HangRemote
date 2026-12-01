<script setup lang="ts">
import { onMounted, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { getVersion } from '@tauri-apps/api/app';
import { openUrl } from '@tauri-apps/plugin-opener';
import { usePlugins } from '@/composables/usePlugins';
import { REPO_URL, useUpdates } from '@/composables/useUpdates';
import { LOCALES, setLocale, type Locale } from '@/i18n';
import ConfirmDialog from '@/components/ConfirmDialog.vue';
import AgentAccessSettings from '@/components/AgentAccessSettings.vue';
import exampleTemplate from '../../plugins/example.json?raw';
import type { Plugin } from '@/types';

const { t, locale } = useI18n();
const { info, loadError, reload, install, remove, openFolder, hasSecret, setSecret, deleteSecret } =
  usePlugins();
const { update, checking, checkError, checkForUpdate } = useUpdates();

const version = ref('');
const message = ref<{ kind: 'ok' | 'error'; text: string } | null>(null);
const removing = ref<Plugin | null>(null);
const fileInput = ref<HTMLInputElement | null>(null);

// API key status and the value being typed, keyed by "plugin/env".
const secretSet = reactive<Record<string, boolean>>({});
const secretDraft = reactive<Record<string, string>>({});

const key = (pluginId: string, envId: string) => `${pluginId}/${envId}`;

async function refreshSecrets() {
  for (const entry of info.value?.entries ?? []) {
    const plugin = entry.plugin;
    if (!plugin?.auth) continue;
    for (const env of plugin.environments) {
      secretSet[key(plugin.id, env.id)] = await hasSecret(plugin.id, env.id);
    }
  }
}

watch(info, refreshSecrets);

function report(kind: 'ok' | 'error', text: string) {
  message.value = { kind, text };
}

async function installContent(content: string) {
  try {
    const id = await install(content);
    report('ok', t('plugins.installed', { id }));
  } catch (e) {
    report('error', String(e));
  }
}

async function importFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (file) await installContent(await file.text());
  if (fileInput.value) fileInput.value.value = '';
}

async function confirmRemove() {
  const plugin = removing.value;
  removing.value = null;
  if (!plugin) return;
  try {
    await remove(plugin.id);
    report('ok', t('plugins.removed', { name: plugin.name }));
  } catch (e) {
    report('error', String(e));
  }
}

async function saveSecret(pluginId: string, envId: string) {
  const k = key(pluginId, envId);
  const value = secretDraft[k]?.trim();
  if (!value) return;
  try {
    await setSecret(pluginId, envId, value);
    secretDraft[k] = '';
    secretSet[k] = true;
  } catch (e) {
    report('error', String(e));
  }
}

async function clearSecret(pluginId: string, envId: string) {
  try {
    await deleteSecret(pluginId, envId);
    secretSet[key(pluginId, envId)] = false;
  } catch (e) {
    report('error', String(e));
  }
}

onMounted(async () => {
  version.value = await getVersion();
  await reload();
});
</script>

<template>
  <div class="mx-auto max-w-4xl space-y-8">
    <section>
      <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 class="text-base font-semibold text-gray-800 dark:text-gray-100">
          {{ t('plugins.title') }}
        </h2>
        <div class="flex flex-wrap gap-2">
          <button class="btn" @click="openFolder()">{{ t('plugins.openFolder') }}</button>
          <button class="btn" @click="reload()">{{ t('plugins.reload') }}</button>
          <button class="btn" @click="installContent(exampleTemplate)">
            {{ t('plugins.addExample') }}
          </button>
          <button class="btn-primary" @click="fileInput?.click()">{{ t('plugins.import') }}</button>
          <input
            ref="fileInput"
            type="file"
            accept=".json,application/json"
            class="hidden"
            @change="importFile"
          />
        </div>
      </div>
      <p class="mb-3 text-sm text-gray-500 dark:text-gray-400">
        {{ t('plugins.intro') }}
        <code v-if="info" class="code text-xs break-all">{{ info.dir }}</code>
      </p>

      <p
        v-if="message"
        class="mb-3 rounded-md px-3 py-2 text-sm"
        :class="
          message.kind === 'ok'
            ? 'bg-green-50 text-green-700 dark:bg-green-900/20 dark:text-green-400'
            : 'bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-400'
        "
      >
        {{ message.text }}
      </p>
      <p v-if="loadError" class="mb-3 text-sm text-red-600">{{ loadError }}</p>

      <div v-if="info && !info.entries.length" class="card p-6 text-center text-sm text-gray-500">
        {{ t('plugins.none') }}
      </div>

      <div class="space-y-3">
        <div v-for="entry in info?.entries ?? []" :key="entry.file" class="card p-4">
          <template v-if="entry.plugin">
            <div class="mb-2 flex items-start justify-between gap-4">
              <div>
                <span class="font-semibold text-gray-800 dark:text-gray-100">{{
                  entry.plugin.name
                }}</span>
                <span class="ml-2 font-mono text-xs text-gray-400">{{ entry.file }}</span>
                <p v-if="entry.plugin.description" class="text-sm text-gray-500 dark:text-gray-400">
                  {{ entry.plugin.description }}
                </p>
              </div>
              <button
                class="text-xs text-red-500 hover:text-red-700"
                @click="removing = entry.plugin"
              >
                {{ t('common.remove') }}
              </button>
            </div>
            <table class="w-full table-fixed text-sm">
              <colgroup>
                <col class="w-40" />
                <col />
                <col v-if="entry.plugin.auth" class="w-72" />
              </colgroup>
              <tbody>
                <tr
                  v-for="env in entry.plugin.environments"
                  :key="env.id"
                  class="border-t border-gray-100 align-middle dark:border-gray-700"
                >
                  <td
                    class="py-2 pr-3 font-medium whitespace-nowrap text-gray-700 dark:text-gray-300"
                  >
                    {{ env.name }}
                    <span
                      v-if="env.production"
                      class="ml-1 rounded bg-red-100 px-1 text-[10px] font-semibold text-red-600 uppercase dark:bg-red-900/30 dark:text-red-400"
                      >prod</span
                    >
                  </td>
                  <td class="py-2 pr-3 font-mono text-xs break-all text-gray-500">
                    {{ env.baseUrl }}
                  </td>
                  <td v-if="entry.plugin.auth" class="py-2 text-right whitespace-nowrap">
                    <template v-if="secretSet[key(entry.plugin.id, env.id)]">
                      <span class="mr-2 text-xs text-green-600 dark:text-green-400">{{
                        t('plugins.keySet')
                      }}</span>
                      <button class="link" @click="clearSecret(entry.plugin.id, env.id)">
                        {{ t('plugins.clearKey') }}
                      </button>
                    </template>
                    <form
                      v-else
                      class="flex justify-end gap-1"
                      @submit.prevent="saveSecret(entry.plugin.id, env.id)"
                    >
                      <input
                        v-model="secretDraft[key(entry.plugin.id, env.id)]"
                        type="password"
                        autocomplete="off"
                        :placeholder="entry.plugin.auth.header"
                        class="input-sm w-48"
                      />
                      <button type="submit" class="btn">{{ t('common.save') }}</button>
                    </form>
                  </td>
                </tr>
              </tbody>
            </table>
            <p v-if="entry.plugin.auth" class="mt-2 text-xs text-gray-400">
              {{ t('plugins.keyHint') }}
            </p>
          </template>
          <template v-else>
            <p class="font-mono text-sm text-gray-700 dark:text-gray-300">{{ entry.file }}</p>
            <p class="text-sm text-red-600 dark:text-red-400">{{ entry.error }}</p>
          </template>
        </div>
      </div>
    </section>

    <AgentAccessSettings />

    <section>
      <h2 class="mb-3 text-base font-semibold text-gray-800 dark:text-gray-100">
        {{ t('settings.language') }}
      </h2>
      <select
        :value="locale"
        class="input-sm"
        @change="setLocale(($event.target as HTMLSelectElement).value as Locale)"
      >
        <option v-for="l in LOCALES" :key="l.code" :value="l.code">{{ l.label }}</option>
      </select>
    </section>

    <section>
      <h2 class="mb-3 text-base font-semibold text-gray-800 dark:text-gray-100">
        {{ t('settings.about') }}
      </h2>
      <div
        class="card flex flex-wrap items-center gap-4 p-4 text-sm text-gray-600 dark:text-gray-300"
      >
        <span>HangRemote {{ version }}</span>
        <button class="btn" :disabled="checking" @click="checkForUpdate(true)">
          {{ checking ? t('common.loading') : t('updates.check') }}
        </button>
        <span v-if="checkError" class="text-red-600">{{ t('updates.failed') }}</span>
        <span v-else-if="update && !update.available" class="text-green-600 dark:text-green-400">
          {{ t('updates.upToDate') }}
        </span>
        <span v-else-if="update?.available">{{
          t('updates.available', { version: update.latest })
        }}</span>
        <button class="link ml-auto" @click="openUrl(REPO_URL)">GitHub</button>
      </div>
    </section>

    <ConfirmDialog
      :visible="removing !== null"
      danger
      :message="t('plugins.confirmRemove', { name: removing?.name ?? '' })"
      :confirm-label="t('common.remove')"
      @confirm="confirmRemove"
      @cancel="removing = null"
    />
  </div>
</template>
