<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import Icon from './Icon.vue';
import { api } from '../lib/api';
import { FONTS, PRESETS, type Theme } from '../lib/theme';
import { useSession } from '../stores/session';
import { useToast } from '../stores/toast';

const emit = defineEmits<{ close: [] }>();
const s = useSession();
const toast = useToast();
const original = { ...s.theme };
const saving = ref(false);
let saveTimer: ReturnType<typeof setTimeout> | undefined;

// Perubahan langsung terlihat, lalu disimpan ke server (berlaku untuk semua kasir outlet).
function update(patch: Partial<Theme>) {
  s.setTheme({ ...s.theme, ...patch });
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 400);
}
async function save() {
  saving.value = true;
  try {
    await api('/settings/theme', { method: 'PUT', body: s.theme });
  } catch (e) {
    toast.err((e as Error).message);
    s.setTheme(original);
  } finally {
    saving.value = false;
  }
}
const onKey = (e: KeyboardEvent) => e.key === 'Escape' && emit('close');
onMounted(() => document.addEventListener('keydown', onKey));
onBeforeUnmount(() => document.removeEventListener('keydown', onKey));
</script>

<template>
  <Teleport to="body">
    <div style="position: fixed; inset: 0; z-index: 70; background: rgba(8, 10, 14, 0.45); display: flex; justify-content: flex-end">
      <button aria-label="Tutup pengaturan" style="flex: 1; border: 0; background: transparent; cursor: default" @click="emit('close')" />
      <aside role="dialog" aria-modal="true" aria-label="Pengaturan tampilan" style="width: 100%; max-width: 400px; height: 100%; overflow-y: auto; background: var(--surface); color: var(--text); padding: 22px; display: flex; flex-direction: column; gap: 22px; box-shadow: -8px 0 32px rgba(0, 0, 0, 0.18)">
        <div style="display: flex; justify-content: space-between; align-items: center">
          <div>
            <h2 style="margin: 0; font-size: 19px; font-weight: 700">Tampilan</h2>
            <div style="font-size: 13px; color: var(--muted)">Khusus pemilik outlet{{ saving ? ' · menyimpan…' : '' }}</div>
          </div>
          <button class="icon-btn" aria-label="Tutup" @click="emit('close')"><Icon name="close" /></button>
        </div>
        <section style="display: flex; flex-direction: column; gap: 10px">
          <h3 style="margin: 0; font-size: 14px; font-weight: 700">Mode</h3>
          <div role="radiogroup" aria-label="Mode" style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px">
            <button v-for="m in (['light', 'dark'] as const)" :key="m" role="radio" :aria-checked="s.theme.mode === m" class="press" :style="{ minHeight: '52px', borderRadius: '14px', border: '2px solid ' + (s.theme.mode === m ? 'var(--accent)' : 'transparent'), background: 'var(--surface-2)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', fontWeight: 600 }" @click="update({ mode: m })">
              <Icon :name="m === 'light' ? 'sun' : 'moon'" :size="18" />{{ m === 'light' ? 'Terang' : 'Gelap' }}
            </button>
          </div>
        </section>
        <section style="display: flex; flex-direction: column; gap: 10px">
          <h3 style="margin: 0; font-size: 14px; font-weight: 700">Warna utama</h3>
          <div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px">
            <button v-for="[name, hex] in PRESETS" :key="hex" class="press" :aria-pressed="s.theme.accent.toUpperCase() === hex" :style="{ display: 'flex', alignItems: 'center', gap: '8px', minHeight: '48px', padding: '0 10px', borderRadius: '12px', border: '2px solid ' + (s.theme.accent.toUpperCase() === hex ? 'var(--accent)' : 'var(--border)'), background: 'var(--surface)', fontSize: '13px', fontWeight: 600 }" @click="update({ accent: hex })">
              <span :style="{ width: '22px', height: '22px', borderRadius: '999px', background: hex, flex: 'none' }" />{{ name }}
            </button>
          </div>
          <label style="display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 52px; padding: 0 12px; border-radius: 12px; border: 1px solid var(--border); font-size: 14px; font-weight: 600">
            <span>Warna sendiri <span class="num" style="font-weight: 500; color: var(--muted); margin-left: 6px">{{ s.theme.accent.toUpperCase() }}</span></span>
            <input type="color" :value="s.theme.accent" style="width: 52px; height: 36px; padding: 0; border: 1px solid var(--border); border-radius: 8px; background: transparent; cursor: pointer" @input="update({ accent: ($event.target as HTMLInputElement).value.toUpperCase() })" />
          </label>
        </section>
        <section style="display: flex; flex-direction: column; gap: 10px">
          <h3 style="margin: 0; font-size: 14px; font-weight: 700">Font</h3>
          <button v-for="f in FONTS" :key="f.id" class="press" :aria-pressed="s.theme.font === f.id" :style="{ textAlign: 'left', padding: '12px 14px', borderRadius: '14px', border: '2px solid ' + (s.theme.font === f.id ? 'var(--accent)' : 'var(--border)'), background: 'var(--surface)', display: 'flex', flexDirection: 'column', gap: '4px', fontFamily: f.family }" @click="update({ font: f.id })">
            <span style="display: flex; justify-content: space-between; width: 100%; gap: 8px"><span style="font-weight: 700; font-size: 15px">{{ f.label }}</span><span style="font-size: 12px; color: var(--muted)">{{ f.note }}</span></span>
            <span style="font-size: 20px; font-weight: 700; letter-spacing: -0.01em">Kopi Susu Gula Aren</span>
            <span class="num" style="font-size: 14px; color: var(--muted)">Rp 1.234.567 · 0123456789</span>
          </button>
        </section>
        <p style="margin: 0; font-size: 13px; color: var(--muted)">Hanya akun pemilik yang bisa membuka pengaturan ini. Pilihan berlaku untuk semua kasir di outlet ini.</p>
      </aside>
    </div>
  </Teleport>
</template>
