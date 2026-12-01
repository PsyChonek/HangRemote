import { ref, watch } from 'vue';

const dark = ref(localStorage.getItem('darkMode') === 'true');

function applyDark() {
  document.documentElement.classList.toggle('dark', dark.value);
}

applyDark();

watch(dark, () => {
  localStorage.setItem('darkMode', String(dark.value));
  applyDark();
});

export function useDarkMode() {
  return {
    dark,
    toggle: () => {
      dark.value = !dark.value;
    },
  };
}
