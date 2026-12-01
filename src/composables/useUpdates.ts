import { ref } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import type { UpdateInfo } from '@/types';

export const REPO_URL = 'https://github.com/PsyChonek/HangRemote';

const update = ref<UpdateInfo | null>(null);
const checking = ref(false);
const checkError = ref<string | null>(null);
const dismissed = ref(false);

/** Asks GitHub for the latest release. Startup checks fail silently. */
async function checkForUpdate(manual = false) {
  checking.value = true;
  checkError.value = null;
  try {
    update.value = await invoke<UpdateInfo>('check_for_update');
    if (manual) dismissed.value = false;
  } catch (e) {
    if (manual) checkError.value = String(e);
  } finally {
    checking.value = false;
  }
}

export function useUpdates() {
  return { update, checking, checkError, dismissed, checkForUpdate };
}
