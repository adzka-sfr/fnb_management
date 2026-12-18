import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { api, tokens } from '../lib/api';
import { applyTheme, cachedTheme, type Theme } from '../lib/theme';
import type { Me, NavItem } from '../lib/types';

export const useSession = defineStore('session', () => {
  const me = ref<Me | null>(null);
  const theme = ref<Theme>(cachedTheme());
  applyTheme(theme.value);

  const isOwner = computed(() => me.value?.user.role === 'OWNER');
  const leaves = computed<NavItem[]>(() => (me.value?.nav ?? []).flatMap((m) => (m.kids ? m.kids : [m])));
  const canOpen = (id: string) => leaves.value.some((l) => l.id === id);
  const firstScreen = computed(() => leaves.value.find((l) => l.id !== 'theme')?.id ?? 'pos');

  function setTheme(t: Theme) {
    theme.value = t;
    applyTheme(t);
  }

  async function loadMe() {
    me.value = await api<Me>('/auth/me');
    if (me.value.theme) setTheme(me.value.theme);
    return me.value;
  }

  function logout() {
    tokens.session = null;
    me.value = null;
  }

  /** Lupakan perangkat ini (kasir harus didaftarkan ulang oleh pemilik). */
  function forgetDevice() {
    tokens.device = null;
    logout();
  }

  return { me, theme, isOwner, leaves, canOpen, firstScreen, setTheme, loadMe, logout, forgetDevice };
});
