<script setup lang="ts">
import { ref } from 'vue';
import Icon from '../components/Icon.vue';
import { api } from '../lib/api';
import { FONTS, PRESETS, type Theme } from '../lib/theme';
import { useSession } from '../stores/session';
import { useToast } from '../stores/toast';

const s = useSession();
const toast = useToast();
const original = { ...s.theme };
const saving = ref(false);
const saved = ref(false);
let saveTimer: ReturnType<typeof setTimeout> | undefined;

// Perubahan langsung terlihat, lalu disimpan ke server (berlaku untuk semua perangkat outlet).
function update(patch: Partial<Theme>) {
  s.setTheme({ ...s.theme, ...patch });
  saved.value = false;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 400);
}
async function save() {
  saving.value = true;
  try {
    await api('/settings/theme', { method: 'PUT', body: s.theme });
    saved.value = true;
  } catch (e) {
    toast.err((e as Error).message);
    s.setTheme(original);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="page" style="max-width: 900px">
    <div style="display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; flex-wrap: wrap">
      <div>
        <h1 class="page-title">Tampilan & tema</h1>
        <p class="page-sub">Mode, warna utama, dan font. Perubahan langsung terlihat dan berlaku untuk semua perangkat di outlet ini.</p>
      </div>
      <span class="badge-soft" aria-live="polite">{{ saving ? 'Menyimpan…' : saved ? 'Tersimpan' : 'Tersimpan otomatis' }}</span>
    </div>

    <section class="card" style="padding: 20px; display: flex; flex-direction: column; gap: 12px">
      <h2 style="margin: 0; font-size: 16px; font-weight: 700">Mode</h2>
      <div role="radiogroup" aria-label="Mode" style="display: grid; grid-template-columns: repeat(2, minmax(0, 220px)); gap: 10px">
        <button v-for="m in (['light', 'dark'] as const)" :key="m" role="radio" :aria-checked="s.theme.mode === m" class="press" :style="{ minHeight: '56px', borderRadius: '14px', border: '2px solid ' + (s.theme.mode === m ? 'var(--accent)' : 'var(--border)'), background: 'var(--surface-2)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', fontWeight: 600 }" @click="update({ mode: m })">
          <Icon :name="m === 'light' ? 'sun' : 'moon'" :size="18" />{{ m === 'light' ? 'Terang' : 'Gelap' }}
        </button>
      </div>
    </section>

    <section class="card" style="padding: 20px; display: flex; flex-direction: column; gap: 12px">
      <h2 style="margin: 0; font-size: 16px; font-weight: 700">Warna utama</h2>
      <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 10px">
        <button v-for="[name, hex] in PRESETS" :key="hex" class="press" :aria-pressed="s.theme.accent.toUpperCase() === hex" :style="{ display: 'flex', alignItems: 'center', gap: '10px', minHeight: '52px', padding: '0 12px', borderRadius: '12px', border: '2px solid ' + (s.theme.accent.toUpperCase() === hex ? 'var(--accent)' : 'var(--border)'), background: 'var(--surface)', fontSize: '14px', fontWeight: 600 }" @click="update({ accent: hex })">
          <span :style="{ width: '24px', height: '24px', borderRadius: '999px', background: hex, flex: 'none' }" />{{ name }}
        </button>
      </div>
      <label style="display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 56px; padding: 0 14px; border-radius: 12px; border: 1px solid var(--border); font-size: 14px; font-weight: 600; max-width: 440px">
        <span>Warna sendiri <span class="num" style="font-weight: 500; color: var(--muted); margin-left: 6px">{{ s.theme.accent.toUpperCase() }}</span></span>
        <input type="color" :value="s.theme.accent" style="width: 56px; height: 38px; padding: 0; border: 1px solid var(--border); border-radius: 8px; background: transparent; cursor: pointer" @input="update({ accent: ($event.target as HTMLInputElement).value.toUpperCase() })" />
      </label>
    </section>

    <section class="card" style="padding: 20px; display: flex; flex-direction: column; gap: 12px">
      <h2 style="margin: 0; font-size: 16px; font-weight: 700">Font</h2>
      <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 10px">
        <button v-for="f in FONTS" :key="f.id" class="press" :aria-pressed="s.theme.font === f.id" :style="{ textAlign: 'left', padding: '14px 16px', borderRadius: '14px', border: '2px solid ' + (s.theme.font === f.id ? 'var(--accent)' : 'var(--border)'), background: 'var(--surface)', display: 'flex', flexDirection: 'column', gap: '4px', fontFamily: f.family }" @click="update({ font: f.id })">
          <span style="display: flex; justify-content: space-between; width: 100%; gap: 8px"><span style="font-weight: 700; font-size: 15px">{{ f.label }}</span><span style="font-size: 12px; color: var(--muted)">{{ f.note }}</span></span>
          <span style="font-size: 20px; font-weight: 700; letter-spacing: -0.01em">Kopi Susu Gula Aren</span>
          <span class="num" style="font-size: 14px; color: var(--muted)">Rp 1.234.567 · 0123456789</span>
        </button>
      </div>
    </section>
    <p style="margin: 0; font-size: 13px; color: var(--muted)">Hanya akun pemilik yang bisa membuka halaman ini.</p>
  </div>
</template>
