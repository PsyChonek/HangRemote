<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

const props = defineProps<{
  visible: boolean;
  message: string;
  confirmLabel?: string;
  /** When set, the user has to type this text before confirming (used on production). */
  requireText?: string | null;
  danger?: boolean;
}>();

const emit = defineEmits<{
  confirm: [];
  cancel: [];
}>();

const { t } = useI18n();
const typed = ref('');

watch(
  () => props.visible,
  () => {
    typed.value = '';
  },
);

const canConfirm = computed(() => !props.requireText || typed.value.trim() === props.requireText);
</script>

<template>
  <Teleport to="body">
    <div
      v-if="visible"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm"
      @click.self="emit('cancel')"
      @keydown.esc="emit('cancel')"
    >
      <form
        class="card mx-4 w-full max-w-md p-6 shadow-xl"
        @submit.prevent="canConfirm && emit('confirm')"
      >
        <p class="mb-4 text-sm break-words whitespace-pre-line text-gray-700 dark:text-gray-300">
          {{ message }}
        </p>
        <div v-if="requireText" class="mb-4">
          <label class="label">{{ t('confirm.typeToConfirm', { text: requireText }) }}</label>
          <input v-model="typed" class="input" autofocus spellcheck="false" />
        </div>
        <div class="flex justify-end gap-3">
          <button type="button" class="btn" @click="emit('cancel')">
            {{ t('common.cancel') }}
          </button>
          <button
            type="submit"
            :disabled="!canConfirm"
            :class="danger ? 'btn-danger' : 'btn-primary'"
          >
            {{ confirmLabel ?? t('common.confirm') }}
          </button>
        </div>
      </form>
    </div>
  </Teleport>
</template>
