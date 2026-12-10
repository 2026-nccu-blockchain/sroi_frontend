<template>
  <div class="auth-layout">
    <RouterView />
  </div>
</template>

<style scoped>
.auth-layout {
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 24px;
  background: var(--ui-canvas);
}
@media (max-width: 520px) { .auth-layout { padding: 12px; } }
</style>
