import { computed, ref } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import type { Plugin, PluginEnvironment, PluginsInfo } from '@/types';

const SELECTION_KEY = 'hangremote.selection';

interface Selection {
  pluginId: string;
  envId: string;
}

function loadSelection(): Selection | null {
  try {
    const value = JSON.parse(localStorage.getItem(SELECTION_KEY) || 'null');
    return value?.pluginId && value?.envId ? value : null;
  } catch {
    return null;
  }
}

const info = ref<PluginsInfo | null>(null);
const selection = ref<Selection | null>(loadSelection());
const loadError = ref<string | null>(null);

const plugins = computed<Plugin[]>(
  () => info.value?.entries.flatMap((e) => (e.plugin ? [e.plugin] : [])) ?? [],
);

const activePlugin = computed<Plugin | null>(
  () => plugins.value.find((p) => p.id === selection.value?.pluginId) ?? null,
);

const activeEnv = computed<PluginEnvironment | null>(
  () => activePlugin.value?.environments.find((e) => e.id === selection.value?.envId) ?? null,
);

/** Changes whenever the app should talk to a different API. */
const connectionKey = computed(() =>
  activePlugin.value && activeEnv.value ? `${activePlugin.value.id}/${activeEnv.value.id}` : null,
);

function select(pluginId: string, envId?: string) {
  const plugin = plugins.value.find((p) => p.id === pluginId);
  if (!plugin) return;
  const env = plugin.environments.find((e) => e.id === envId) ?? plugin.environments[0];
  selection.value = { pluginId, envId: env.id };
  localStorage.setItem(SELECTION_KEY, JSON.stringify(selection.value));
}

async function reload() {
  try {
    info.value = await invoke<PluginsInfo>('list_plugins');
    loadError.value = null;
  } catch (e) {
    loadError.value = String(e);
    return;
  }
  if (!activeEnv.value) {
    if (plugins.value.length) select(plugins.value[0].id);
    else selection.value = null;
  }
}

async function install(content: string): Promise<string> {
  const id = await invoke<string>('install_plugin', { content });
  await reload();
  if (!activeEnv.value || selection.value?.pluginId === id) select(id, selection.value?.envId);
  return id;
}

async function remove(pluginId: string) {
  await invoke('remove_plugin', { pluginId });
  await reload();
}

function openFolder() {
  return invoke('open_plugin_folder');
}

function hasSecret(pluginId: string, envId: string) {
  return invoke<boolean>('has_secret', { pluginId, envId });
}

function setSecret(pluginId: string, envId: string, value: string) {
  return invoke('set_secret', { pluginId, envId, value });
}

function deleteSecret(pluginId: string, envId: string) {
  return invoke('delete_secret', { pluginId, envId });
}

export function usePlugins() {
  return {
    info,
    plugins,
    loadError,
    activePlugin,
    activeEnv,
    connectionKey,
    select,
    reload,
    install,
    remove,
    openFolder,
    hasSecret,
    setSecret,
    deleteSecret,
  };
}
