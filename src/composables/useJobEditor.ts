import { ref } from 'vue';
import type { RecurringJob } from '@/types';

// The job form modal lives in App.vue so any view can open it.
const editorOpen = ref(false);
const editingJob = ref<RecurringJob | null>(null);

function openEditor(job: RecurringJob | null = null) {
  editingJob.value = job;
  editorOpen.value = true;
}

function closeEditor() {
  editorOpen.value = false;
}

export function useJobEditor() {
  return { editorOpen, editingJob, openEditor, closeEditor };
}
