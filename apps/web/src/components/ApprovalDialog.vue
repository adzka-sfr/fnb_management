<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import Icon from './Icon.vue';
import Sheet from './Sheet.vue';
import { useApproval } from '../stores/approval';

/** Dialog PIN manajer (atau kata sandi pemilik) untuk tindakan yang perlu persetujuan. */
const ap = useApproval();
const mode = ref<'pin' | 'password'>('pin');
const pin = ref('');
const password = ref('');
const p = computed(() => ap.pending);
const canSend = computed(() => (mode.value === 'pin' ? pin.value.length >= 4 : password.value.length > 0) && !p.value?.busy);

function press(k: string) {
  if (k === 'back') pin.value = pin.value.slice(0, -1);
  else if (pin.value.length < 6) pin.value += k;
}
function send() {
  if (!canSend.value || !p.value) return;
  p.value.submit(mode.value === 'pin' ? { pin: pin.value } : { password: password.value });
  pin.value = '';
}
function onKey(e: KeyboardEvent) {
  // hanya saat dialog terbuka; jangan menahan ketikan di kolom isian mana pun (mis. info rekening transfer)
  const el = e.target as HTMLElement | null;
  if (!p.value || mode.value !== 'pin' || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el?.tagName ?? '') || el?.isContentEditable) return;
  if (/^\d$/.test(e.key)) press(e.key);
  else if (e.key === 'Backspace') press('back');
  else if (e.key === 'Enter') send();
  else return;
  e.preventDefault();
}
onMounted(() => document.addEventListener('keydown', onKey));
onBeforeUnmount(() => document.removeEventListener('keydown', onKey));
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'back'];
</script>

<template>
  <Sheet v-if="p" title="Persetujuan manajer" :subtitle="p.what" :width="380" :z="90" @close="p.cancel()">
    <div style="display: flex; flex-direction: column; gap: 14px; align-items: stretch">
      <p style="margin: 0; font-size: 14px; color: var(--muted)">Minta manajer memasukkan PIN-nya di perangkat ini. Tindakan ini dicatat di Jejak aktivitas beserta nama penyetuju.</p>
      <template v-if="mode === 'pin'">
        <div class="dots" role="img" :aria-label="pin.length + ' angka PIN dimasukkan'">
          <span v-for="i in 6" :key="i" :class="{ on: i <= pin.length, opt: i > 4 }" />
        </div>
        <div class="pad" role="group" aria-label="Tombol PIN">
          <template v-for="(k, i) in KEYS" :key="i">
            <span v-if="!k" />
            <button v-else type="button" class="press num" :aria-label="k === 'back' ? 'Hapus satu angka' : 'Angka ' + k" @click="press(k)">
              <Icon v-if="k === 'back'" name="backspace" :size="22" />
              <template v-else>{{ k }}</template>
            </button>
          </template>
        </div>
      </template>
      <label v-else class="field">Kata sandi pemilik<input v-model="password" type="password" class="input" autocomplete="current-password" autofocus @keydown.enter="send" /></label>
      <p v-if="p.error" role="alert" style="margin: 0; color: var(--danger); font-weight: 700; font-size: 14px; text-align: center">{{ p.error }}</p>
      <button type="button" class="btn btn-primary press" style="min-height: 52px; border-radius: 14px" :disabled="!canSend" :style="{ opacity: canSend ? 1 : 0.5 }" @click="send">{{ p.busy ? 'Memeriksa…' : 'Setujui' }}</button>
      <button type="button" style="border: 0; background: transparent; color: var(--accent-text); font-weight: 600; min-height: 40px" @click="mode = mode === 'pin' ? 'password' : 'pin'">{{ mode === 'pin' ? 'Pemilik? Pakai kata sandi' : 'Pakai PIN manajer' }}</button>
    </div>
  </Sheet>
</template>

<style scoped>
.dots { display: flex; justify-content: center; gap: 12px; padding: 6px 0; }
.dots span { width: 14px; height: 14px; border-radius: 50%; border: 2px solid var(--border); }
.dots span.opt { border-style: dashed; }
.dots span.on { background: var(--accent); border-color: var(--accent); }
.pad { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.pad button { min-height: 56px; border-radius: 14px; border: 1px solid var(--border); background: var(--surface); font-size: 22px; font-weight: 700; display: grid; place-items: center; }
</style>
