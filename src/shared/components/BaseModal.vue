<script setup lang="ts">
defineProps<{
  open: boolean;
}>();
</script>

<template>
  <div v-if="open" class="base-modal">
    <div class="base-modal__content">
      <slot />
    </div>
  </div>
</template>

<style scoped>
.base-modal {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: grid;
  place-items: center;
  padding: 16px;
  background: rgba(17, 24, 39, 0.4);
}

.base-modal__content {
  min-width: 300px;
  max-width: 100%;
  max-height: calc(100dvh - 32px);
  overflow-y: auto;
  padding: 20px;
  background: #ffffff;
  border-radius: 10px;
}

@media (max-width: 420px) {
  .base-modal__content { min-width: 0; }
}
</style>
