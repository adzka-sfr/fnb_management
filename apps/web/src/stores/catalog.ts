import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { api } from '../lib/api';
import type { Catalog } from '../lib/types';

export const useCatalog = defineStore('catalog', () => {
  const data = ref<Catalog>({ topToday: [], categories: [], products: [], modifierGroups: [] });
  const loaded = ref(false);
  const loading = ref(false);
  const error = ref('');

  /** quiet = muat ulang di latar (kabar realtime) tanpa indikator memuat dan tanpa menimpa pesan galat. */
  async function load(quiet = false) {
    if (!quiet) {
      loading.value = true;
      error.value = '';
    }
    try {
      data.value = await api<Catalog>('/catalog');
      loaded.value = true;
    } catch (e) {
      if (!quiet) error.value = (e as Error).message;
    } finally {
      loading.value = false;
    }
  }

  const productById = computed(() => new Map(data.value.products.map((p) => [p.id, p])));
  const groupById = computed(() => new Map(data.value.modifierGroups.map((g) => [g.id, g])));

  return { data, loaded, loading, error, load, productById, groupById };
});
