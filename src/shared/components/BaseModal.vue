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
  background: var(--ui-overlay);
}

.base-modal__content {
  min-width: 300px;
  max-width: 100%;
  max-height: calc(100dvh - 32px);
  overflow-y: auto;
  padding: 20px;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius);
  background: var(--ui-panel);
  box-shadow: var(--ui-shadow);
}

@media (max-width: 420px) {
  .base-modal__content { min-width: 0; }
}
</style>
