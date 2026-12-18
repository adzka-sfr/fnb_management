import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { api } from '../lib/api';
import type { Catalog } from '../lib/types';

export const useCatalog = defineStore('catalog', () => {
  const data = ref<Catalog>({ topToday: [], categories: [], products: [], modifierGroups: [] });
  const loaded = ref(false);
  const loading = ref(false);
  const error = ref('');

  async function load() {
    loading.value = true;
    error.value = '';
    try {
      data.value = await api<Catalog>('/catalog');
      loaded.value = true;
    } catch (e) {
      error.value = (e as Error).message;
    } finally {
      loading.value = false;
    }
  }

  const productById = computed(() => new Map(data.value.products.map((p) => [p.id, p])));
  const groupById = computed(() => new Map(data.value.modifierGroups.map((g) => [g.id, g])));

  return { data, loaded, loading, error, load, productById, groupById };
});
