import { ref } from 'vue';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  getStatus,
  onConfirmRequest,
  regenerateToken as pluginRegenerateToken,
  registerTool,
  respondToConfirm,
  setAutoApprove as pluginSetAutoApprove,
  setEnabled as pluginSetEnabled,
  setPort as pluginSetPort,
  watchActivity,
  type AgentActivity,
  type ConfirmRequest,
  type Status,
} from 'tauri-plugin-agent-bridge-api';
import { i18n } from '@/i18n';
import { createAgentTools, resolveEnvironment, type ResolvedEnvironment } from '@/lib/agentTools';
import { createConfirmQueue } from '@/lib/confirmQueue';
import { useApi } from '@/composables/useApi';
import { usePlugins } from '@/composables/usePlugins';
import { useLog } from '@/composables/useLog';

const ACTIVITY_LIMIT = 20;
/** The plugin's default confirm timeout. */
const CONFIRM_TIMEOUT_MS = 120_000;
/** Ignore clicks this long after a new confirmation appears, so a click meant for the previous one cannot answer it. */
const CONFIRM_LOCK_MS = 500;

const { remote, refreshIfActive, getOriginalCron } = useApi();
const { info, plugins, connectionKey, reload } = usePlugins();
const { addLog } = useLog();

const status = ref<Status | null>(null);
const statusError = ref<string | null>(null);
const busy = ref(false);
// Running calls and recent calls (newest first), for the activity indicator and settings.
const agentActivity = ref<AgentActivity>({ running: [], recent: [] });

export interface PendingConfirm {
  id: string;
  request: ConfirmRequest;
  /** null when the arguments do not name a known environment (the call will fail anyway). */
  env: ResolvedEnvironment | null;
}

// Write tool confirmations wait here; App.vue shows the current one in ConfirmDialog.
const currentConfirm = ref<PendingConfirm | null>(null);
const confirms = createConfirmQueue<Omit<PendingConfirm, 'id'>>({
  timeoutMs: CONFIRM_TIMEOUT_MS,
  lockMs: CONFIRM_LOCK_MS,
  respond: (id, approved) => void respondToConfirm(id, approved).catch(() => undefined),
  onChange: (current) => {
    currentConfirm.value = current && { id: current.id, ...current.value };
  },
});

async function loadedPlugins() {
  if (!info.value) await reload();
  return plugins.value;
}

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

async function showConfirm(request: ConfirmRequest) {
  let env: ResolvedEnvironment | null;
  try {
    const args = request.arguments as { environment?: unknown } | null;
    const value = typeof args?.environment === 'string' ? args.environment.trim() : undefined;
    env = resolveEnvironment(await loadedPlugins(), value, null, true);
  } catch {
    env = null;
  }
  confirms.add(request.id, { request, env });
  // The request usually comes while the user is in the terminal, bring the window up.
  const window = getCurrentWindow();
  await window.unminimize().catch(() => undefined);
  await window.setFocus().catch(() => undefined);
}

/** Answers the request with this id, only if it is still the one on screen. */
function answerConfirm(id: string, approved: boolean) {
  confirms.answer(id, approved);
}

let started = false;

/**
 * Registers the agent tools, the in-app confirmation and the activity listener. Call once from
 * the main window at startup: webview tools vanish on reload and are registered again here.
 */
async function startAgentBridge() {
  if (started) return;
  started = true;
  const tools = createAgentTools({
    plugins: loadedPlugins,
    activeEnvironment: () => connectionKey.value,
    api: remote,
    originalCron: (job, environmentId) => getOriginalCron(job, environmentId),
    refresh: refreshIfActive,
    t: (key, params) => i18n.global.t(key, params ?? {}),
  });
  try {
    for (const tool of tools) await registerTool(tool);
    await onConfirmRequest((request) => {
      void showConfirm(request);
      return undefined;
    });
    await watchActivity(
      (current) => {
        agentActivity.value = current;
      },
      { recentLimit: ACTIVITY_LIMIT },
    );
    // Loaded after the tools are registered, so the tool list is complete. The sidebar badge
    // shows it from the start.
    status.value = await getStatus();
  } catch (e) {
    // Outside Tauri (plain browser dev) the plugin is not there.
    addLog('warn', 'agent', `Agent tools not registered: ${errorText(e)}`);
  }
}

async function run(action: () => Promise<Status>) {
  busy.value = true;
  statusError.value = null;
  try {
    status.value = await action();
  } catch (e) {
    statusError.value = errorText(e);
  } finally {
    busy.value = false;
  }
}

function refreshStatus() {
  return run(getStatus);
}

function setEnabled(enabled: boolean) {
  return run(() => pluginSetEnabled(enabled));
}

function setPort(port: number) {
  return run(() => pluginSetPort(port));
}

function regenerateToken() {
  return run(pluginRegenerateToken);
}

function setAutoApprove(tool: string, allowed: boolean) {
  return run(() => pluginSetAutoApprove(tool, allowed));
}

export function useAgentBridge() {
  return {
    status,
    statusError,
    busy,
    agentActivity,
    currentConfirm,
    answerConfirm,
    startAgentBridge,
    refreshStatus,
    setEnabled,
    setPort,
    regenerateToken,
    setAutoApprove,
  };
}
