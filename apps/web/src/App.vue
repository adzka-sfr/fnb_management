<script setup lang="ts">
import Toasts from './components/Toasts.vue';
import ApprovalDialog from './components/ApprovalDialog.vue';
</script>
<template>
  <RouterView />
  <Toasts />
  <ApprovalDialog />
</template>
