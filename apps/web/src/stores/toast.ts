import { defineStore } from 'pinia';
import { ref } from 'vue';

export const useToast = defineStore('toast', () => {
  const items = ref<{ id: number; text: string; kind: 'ok' | 'err' }[]>([]);
  let n = 0;
  function show(text: string, kind: 'ok' | 'err' = 'ok') {
    const id = ++n;
    items.value.push({ id, text, kind });
    setTimeout(() => (items.value = items.value.filter((t) => t.id !== id)), kind === 'err' ? 5000 : 2800);
  }
  return { items, show, ok: (t: string) => show(t, 'ok'), err: (t: string) => show(t, 'err') };
});
