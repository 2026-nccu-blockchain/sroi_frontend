<script setup lang="ts">
defineProps<{
  type?: "button" | "submit" | "reset";
}>();
</script>

<template>
  <button :type="type ?? 'button'" class="base-button">
    <slot />
  </button>
</template>

<style scoped>
.base-button {
  border: none;
  border-radius: var(--ui-radius);
  background: var(--ui-action);
  color: #ffffff;
  padding: 10px 14px;
  cursor: pointer;
}
.base-button:hover:not(:disabled) { background: var(--ui-action-hover); }
</style>
